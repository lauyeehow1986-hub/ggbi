/**
 * Preset 83 — Offline Origin-Destination Arc / Flow Map Engine
 * Pure TypeScript, zero network, zero DOM globals, zero Math.random(),
 * zero eval / new Function / WebAssembly.
 */

export type OdRegion = "world" | "us" | "europe" | "apac";

export interface OdFlowInputRow {
  origin: string;
  destination: string;
  flow: number;
  category?: string | null;
  originLat?: number | null;
  originLon?: number | null;
  destLat?: number | null;
  destLon?: number | null;
  rowIndex?: number;
}

export interface OdHubNode {
  id: string;
  label: string;
  lon: number;
  lat: number;
  x: number;
  y: number;
  inflow: number;
  outflow: number;
  totalVolume: number;
  netFlow: number;
  selfVolume: number;
  resolved: boolean;
  inBounds: boolean;
}

export interface OdFlowArc {
  id: string;
  originId: string;
  originLabel: string;
  destinationId: string;
  destinationLabel: string;
  category: string | null;
  flow: number;
  share: number;
  rank: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  x2: number;
  y2: number;
  chordLength: number;
}

export interface OdFlowMapOptions {
  region?: OdRegion;
  topN?: number;
  width?: number;
  height?: number;
  curvature?: number;
}

export interface OdProjectedPolygon {
  id: string;
  points: [number, number][];
}

export interface OdRegionBounds {
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
}

export interface OdFlowMapResult {
  region: OdRegion;
  bounds: OdRegionBounds;
  hubs: OdHubNode[];
  arcs: OdFlowArc[];
  polygons: OdProjectedPolygon[];
  totalFlow: number;
  displayedFlow: number;
  totalArcsBeforeTopN: number;
  skippedRowCount: number;
  selfLoopFlow: number;
  unresolvedHubCount: number;
}

const MERCATOR_LAT_MIN = -60;
const MERCATOR_LAT_MAX = 75;

const REGION_BOUNDS: Readonly<Record<OdRegion, OdRegionBounds>> = {
  world: { lonMin: -170, lonMax: 180, latMin: -52, latMax: 72 },
  us: { lonMin: -127, lonMax: -65, latMin: 23, latMax: 51 },
  europe: { lonMin: -12, lonMax: 42, latMin: 34, latMax: 71 },
  apac: { lonMin: 65, lonMax: 180, latMin: -48, latMax: 55 }
};

/**
 * Offline dictionary of major world cities, IATA 3-letter hub codes,
 * countries (ISO-2, ISO-3, full names), and key US states.
 * All coordinates are [lon, lat] in decimal degrees (WGS84).
 */
export const OFFLINE_HUB_COORDS: Readonly<Record<string, readonly [number, number]>> = {
  // Asia-Pacific cities & IATA hubs
  singapore: [103.8198, 1.3521],
  sin: [103.9915, 1.3644],
  "hong kong": [114.1694, 22.3193],
  hkg: [113.9185, 22.308],
  tokyo: [139.6917, 35.6895],
  nrt: [140.3929, 35.772],
  hnd: [139.7798, 35.5494],
  osaka: [135.5023, 34.6937],
  kix: [135.2442, 34.4347],
  seoul: [126.978, 37.5665],
  icn: [126.4407, 37.4602],
  shanghai: [121.4737, 31.2304],
  pvg: [121.8083, 31.1443],
  beijing: [116.4074, 39.9042],
  pek: [116.6031, 40.0799],
  shenzhen: [114.0579, 22.5431],
  szx: [113.8107, 22.6393],
  guangzhou: [113.2644, 23.1291],
  can: [113.2988, 23.3924],
  taipei: [121.5654, 25.033],
  tpe: [121.2339, 25.0777],
  bangkok: [100.5018, 13.7563],
  bkk: [100.7501, 13.69],
  "kuala lumpur": [101.6869, 3.139],
  kul: [101.7099, 2.7456],
  jakarta: [106.8456, -6.2088],
  cgk: [106.6559, -6.1256],
  manila: [120.9842, 14.5995],
  mnl: [121.0194, 14.5086],
  "ho chi minh city": [106.6297, 10.8231],
  sgn: [106.6519, 10.8185],
  hanoi: [105.8342, 21.0278],
  han: [105.8072, 21.2212],
  delhi: [77.209, 28.6139],
  del: [77.1025, 28.5562],
  mumbai: [72.8777, 19.076],
  bom: [72.8679, 19.0896],
  bengaluru: [77.5946, 12.9716],
  bangalore: [77.5946, 12.9716],
  blr: [77.7066, 13.1986],
  chennai: [80.2707, 13.0827],
  maa: [80.1637, 12.9941],
  kolkata: [88.3639, 22.5726],
  ccu: [88.4467, 22.6547],
  hyderabad: [78.4867, 17.385],
  hyd: [78.4294, 17.2403],
  karachi: [67.0011, 24.8607],
  dhaka: [90.4125, 23.8103],
  colombo: [79.8612, 6.9271],
  sydney: [151.2093, -33.8688],
  syd: [151.1772, -33.9461],
  melbourne: [144.9631, -37.8136],
  mel: [144.8433, -37.6733],
  brisbane: [153.0251, -27.4698],
  bne: [153.1175, -27.3842],
  perth: [115.8605, -31.9505],
  per: [115.9672, -31.9403],
  auckland: [174.7633, -36.8485],
  akl: [174.7917, -37.0082],
  chengdu: [104.0668, 30.5728],
  chongqing: [106.5516, 29.4316],
  wuhan: [114.3055, 30.5928],

  // Middle East & Africa
  dubai: [55.2708, 25.2048],
  dxb: [55.3657, 25.2532],
  "abu dhabi": [54.3773, 24.4539],
  auh: [54.6511, 24.433],
  doha: [51.531, 25.2854],
  doh: [51.6138, 25.2609],
  riyadh: [46.6753, 24.7136],
  ruh: [46.6988, 24.9576],
  jeddah: [39.1925, 21.4858],
  "tel aviv": [34.7818, 32.0853],
  tlv: [34.8867, 32.0114],
  istanbul: [28.9784, 41.0082],
  ist: [28.7519, 41.2753],
  cairo: [31.2357, 30.0444],
  cai: [31.4056, 30.1219],
  johannesburg: [28.0473, -26.2041],
  jnb: [28.246, -26.1392],
  "cape town": [18.4241, -33.9249],
  cpt: [18.6017, -33.9648],
  nairobi: [36.8219, -1.2921],
  nbo: [36.9278, -1.3192],
  lagos: [3.3792, 6.5244],
  los: [3.3212, 6.5774],
  casablanca: [-7.5898, 33.5731],
  "addis ababa": [38.7578, 8.9806],
  add: [38.7993, 8.9779],

  // Europe
  london: [-0.1276, 51.5072],
  lhr: [-0.4543, 51.47],
  lgw: [-0.1821, 51.1537],
  paris: [2.3522, 48.8566],
  cdg: [2.55, 49.0097],
  ory: [2.3794, 48.7262],
  amsterdam: [4.9041, 52.3676],
  ams: [4.7639, 52.3086],
  frankfurt: [8.6821, 50.1109],
  fra: [8.5622, 50.0379],
  munich: [11.582, 48.1351],
  muc: [11.7861, 48.3538],
  berlin: [13.405, 52.52],
  ber: [13.5033, 52.3667],
  hamburg: [9.9937, 53.5511],
  madrid: [-3.7038, 40.4168],
  mad: [-3.5676, 40.4983],
  barcelona: [2.1734, 41.3851],
  bcn: [2.0833, 41.2974],
  rome: [12.4964, 41.9028],
  fco: [12.2389, 41.8003],
  milan: [9.19, 45.4642],
  mxp: [8.7281, 45.63],
  zurich: [8.5417, 47.3769],
  zrh: [8.5492, 47.4647],
  geneva: [6.1432, 46.2044],
  vienna: [16.3738, 48.2082],
  vie: [16.5697, 48.1103],
  brussels: [4.3517, 50.8503],
  bru: [4.4844, 50.9014],
  dublin: [-6.2603, 53.3498],
  dub: [-6.2701, 53.4213],
  lisbon: [-9.1393, 38.7223],
  lis: [-9.1359, 38.7756],
  copenhagen: [12.5683, 55.6761],
  cph: [12.656, 55.618],
  stockholm: [18.0686, 59.3293],
  arn: [17.9186, 59.6519],
  oslo: [10.7522, 59.9139],
  osl: [11.1004, 60.1939],
  helsinki: [24.9384, 60.1699],
  hel: [24.9633, 60.3172],
  warsaw: [21.0122, 52.2297],
  waw: [20.9671, 52.1657],
  prague: [14.4378, 50.0755],
  prg: [14.26, 50.1008],
  budapest: [19.0402, 47.4979],
  athens: [23.7275, 37.9838],
  ath: [23.9445, 37.9364],
  rotterdam: [4.4777, 51.9244],
  antwerp: [4.4025, 51.2194],
  moscow: [37.6173, 55.7558],
  svo: [37.4146, 55.9726],
  manchester: [-2.2426, 53.4808],
  edinburgh: [-3.1883, 55.9533],

  // North America cities & IATA hubs
  "new york": [-74.006, 40.7128],
  jfk: [-73.7781, 40.6413],
  ewr: [-74.1745, 40.6895],
  lga: [-73.874, 40.7769],
  "los angeles": [-118.2437, 34.0522],
  lax: [-118.4085, 33.9416],
  chicago: [-87.6298, 41.8781],
  ord: [-87.9073, 41.9742],
  dallas: [-96.797, 32.7767],
  dfw: [-97.0403, 32.8998],
  atlanta: [-84.388, 33.749],
  atl: [-84.4277, 33.6407],
  miami: [-80.1918, 25.7617],
  mia: [-80.2906, 25.7959],
  seattle: [-122.3321, 47.6062],
  sea: [-122.3088, 47.4502],
  "san francisco": [-122.4194, 37.7749],
  sfo: [-122.379, 37.6213],
  boston: [-71.0589, 42.3601],
  bos: [-71.0052, 42.3656],
  washington: [-77.0369, 38.9072],
  iad: [-77.4565, 38.9531],
  dca: [-77.0402, 38.8512],
  houston: [-95.3698, 29.7604],
  iah: [-95.3414, 29.9902],
  denver: [-104.9903, 39.7392],
  den: [-104.6737, 39.8561],
  phoenix: [-112.074, 33.4484],
  phx: [-112.0119, 33.4373],
  philadelphia: [-75.1652, 39.9526],
  phl: [-75.2424, 39.8744],
  charlotte: [-80.8431, 35.2271],
  clt: [-80.9431, 35.214],
  "las vegas": [-115.1398, 36.1699],
  las: [-115.1522, 36.084],
  detroit: [-83.0458, 42.3314],
  dtw: [-83.3534, 42.2162],
  minneapolis: [-93.265, 44.9778],
  msp: [-93.2218, 44.8848],
  austin: [-97.7431, 30.2672],
  "san diego": [-117.1611, 32.7157],
  orlando: [-81.3792, 28.5383],
  mco: [-81.3081, 28.4312],
  toronto: [-79.3832, 43.6532],
  yyz: [-79.6248, 43.6777],
  vancouver: [-123.1207, 49.2827],
  yvr: [-123.184, 49.1939],
  montreal: [-73.5673, 45.5017],
  yul: [-73.7408, 45.4706],
  "mexico city": [-99.1332, 19.4326],
  mex: [-99.0721, 19.4361],

  // South America
  "sao paulo": [-46.6333, -23.5505],
  gru: [-46.4731, -23.4356],
  "rio de janeiro": [-43.1729, -22.9068],
  gig: [-43.2506, -22.8099],
  "buenos aires": [-58.3816, -34.6037],
  eze: [-58.5358, -34.8222],
  santiago: [-70.6693, -33.4489],
  scl: [-70.7944, -33.393],
  bogota: [-74.0721, 4.711],
  bog: [-74.1469, 4.7016],
  lima: [-77.0428, -12.0464],
  lim: [-77.1143, -12.0219],
  "panama city": [-79.5199, 8.9824],
  pty: [-79.3835, 9.0714],

  // Key US States
  california: [-119.4179, 36.7783],
  texas: [-99.9018, 31.9686],
  "new york state": [-75.4999, 43.2994],
  florida: [-81.5158, 27.6648],
  illinois: [-89.3985, 40.6331],
  pennsylvania: [-77.1945, 41.2033],
  ohio: [-82.9071, 40.4173],
  georgia: [-82.9001, 32.1656],
  "north carolina": [-79.0193, 35.7596],
  michigan: [-85.6024, 44.3148],
  "new jersey": [-74.4057, 40.0583],
  virginia: [-78.6569, 37.4316],
  "washington state": [-120.7401, 47.7511],
  arizona: [-111.0937, 34.0489],
  massachusetts: [-71.3824, 42.4072],
  colorado: [-105.7821, 39.5501],
  oregon: [-120.5542, 43.8041],
  nevada: [-116.4194, 38.8026],
  tennessee: [-86.5804, 35.5175],
  minnesota: [-94.6859, 46.7296],
  missouri: [-91.8318, 37.9643],
  wisconsin: [-89.6165, 43.7844],
  maryland: [-76.6413, 39.0458],
  indiana: [-86.1349, 40.2672],

  // Countries (Full name, ISO-2, ISO-3)
  "united states": [-98.5795, 39.8283],
  us: [-98.5795, 39.8283],
  usa: [-98.5795, 39.8283],
  canada: [-106.3468, 56.1304],
  ca: [-106.3468, 56.1304],
  mexico: [-102.5528, 23.6345],
  mx: [-102.5528, 23.6345],
  brazil: [-51.9253, -14.235],
  br: [-51.9253, -14.235],
  bra: [-51.9253, -14.235],
  argentina: [-63.6167, -38.4161],
  ar: [-63.6167, -38.4161],
  arg: [-63.6167, -38.4161],
  chile: [-71.543, -35.6751],
  cl: [-71.543, -35.6751],
  colombia: [-74.2973, 4.5709],
  co: [-74.2973, 4.5709],
  "united kingdom": [-3.436, 55.3781],
  uk: [-3.436, 55.3781],
  gb: [-3.436, 55.3781],
  gbr: [-3.436, 55.3781],
  france: [2.2137, 46.2276],
  fr: [2.2137, 46.2276],
  germany: [10.4515, 51.1657],
  de: [10.4515, 51.1657],
  deu: [10.4515, 51.1657],
  netherlands: [5.2913, 52.1326],
  nl: [5.2913, 52.1326],
  nld: [5.2913, 52.1326],
  belgium: [4.4699, 50.5039],
  be: [4.4699, 50.5039],
  bel: [4.4699, 50.5039],
  spain: [-3.7492, 40.4637],
  es: [-3.7492, 40.4637],
  esp: [-3.7492, 40.4637],
  italy: [12.5674, 41.8719],
  it: [12.5674, 41.8719],
  ita: [12.5674, 41.8719],
  switzerland: [8.2275, 46.8182],
  ch: [8.2275, 46.8182],
  che: [8.2275, 46.8182],
  austria: [14.5501, 47.5162],
  at: [14.5501, 47.5162],
  aut: [14.5501, 47.5162],
  sweden: [18.6435, 60.1282],
  se: [18.6435, 60.1282],
  swe: [18.6435, 60.1282],
  norway: [8.4689, 60.472],
  no: [8.4689, 60.472],
  nor: [8.4689, 60.472],
  denmark: [9.5018, 56.2639],
  dk: [9.5018, 56.2639],
  dnk: [9.5018, 56.2639],
  finland: [25.7482, 61.9241],
  fi: [25.7482, 61.9241],
  fin: [25.7482, 61.9241],
  poland: [19.1451, 51.9194],
  pl: [19.1451, 51.9194],
  pol: [19.1451, 51.9194],
  ireland: [-8.2439, 53.4129],
  ie: [-8.2439, 53.4129],
  irl: [-8.2439, 53.4129],
  portugal: [-8.2245, 39.3999],
  pt: [-8.2245, 39.3999],
  prt: [-8.2245, 39.3999],
  turkey: [35.2433, 38.9637],
  tr: [35.2433, 38.9637],
  tur: [35.2433, 38.9637],
  russia: [105.3188, 61.524],
  ru: [105.3188, 61.524],
  rus: [105.3188, 61.524],
  "united arab emirates": [53.8478, 23.4241],
  uae: [53.8478, 23.4241],
  ae: [53.8478, 23.4241],
  are: [53.8478, 23.4241],
  "saudi arabia": [45.0792, 23.8859],
  sa: [45.0792, 23.8859],
  sau: [45.0792, 23.8859],
  egypt: [30.8025, 26.8206],
  eg: [30.8025, 26.8206],
  egy: [30.8025, 26.8206],
  "south africa": [22.9375, -30.5595],
  za: [22.9375, -30.5595],
  zaf: [22.9375, -30.5595],
  nigeria: [8.6753, 9.082],
  ng: [8.6753, 9.082],
  kenya: [37.9062, -0.0236],
  ke: [37.9062, -0.0236],
  india: [78.9629, 20.5937],
  in: [78.9629, 20.5937],
  ind: [78.9629, 20.5937],
  china: [104.1954, 35.8617],
  cn: [104.1954, 35.8617],
  chn: [104.1954, 35.8617],
  japan: [138.2529, 36.2048],
  jp: [138.2529, 36.2048],
  jpn: [138.2529, 36.2048],
  "south korea": [127.7669, 35.9078],
  kr: [127.7669, 35.9078],
  kor: [127.7669, 35.9078],
  sg: [103.8198, 1.3521],
  sgp: [103.8198, 1.3521],
  malaysia: [101.9758, 4.2105],
  my: [101.9758, 4.2105],
  mys: [101.9758, 4.2105],
  indonesia: [113.9213, -0.7893],
  id: [113.9213, -0.7893],
  idn: [113.9213, -0.7893],
  thailand: [100.9925, 15.87],
  th: [100.9925, 15.87],
  tha: [100.9925, 15.87],
  vietnam: [108.2772, 14.0583],
  vn: [108.2772, 14.0583],
  vnm: [108.2772, 14.0583],
  philippines: [121.774, 12.8797],
  ph: [121.774, 12.8797],
  taiwan: [120.9605, 23.6978],
  tw: [120.9605, 23.6978],
  twn: [120.9605, 23.6978],
  hk: [114.1694, 22.3193],
  australia: [133.7751, -25.2744],
  au: [133.7751, -25.2744],
  aus: [133.7751, -25.2744],
  "new zealand": [174.886, -40.9006],
  nz: [174.886, -40.9006],
  nzl: [174.886, -40.9006]
};

const HUB_ALIASES: Readonly<Record<string, string>> = {
  nyc: "new york",
  "new york city": "new york",
  "la": "los angeles",
  "sf": "san francisco",
  "dc": "washington",
  "washington dc": "washington",
  "washington d.c.": "washington",
  "u.s.": "united states",
  "u.s.a.": "united states",
  "united states of america": "united states",
  "u.k.": "united kingdom",
  "great britain": "united kingdom",
  "england": "united kingdom",
  "sg.": "singapore",
  "s'pore": "singapore",
  "prc": "china",
  "peoples republic of china": "china",
  "korea": "south korea",
  "republic of korea": "south korea",
  "rok": "south korea",
  "holland": "netherlands",
  "the netherlands": "netherlands",
  "saigon": "ho chi minh city",
  "hcmc": "ho chi minh city",
  "bombay": "mumbai",
  "calcutta": "kolkata",
  "madras": "chennai",
  "new delhi": "delhi",
  "kl": "kuala lumpur",
  "u.a.e.": "united arab emirates",
  "hk sar": "hong kong",
  "hong kong sar": "hong kong",
  "turkiye": "turkey"
};

/**
 * Simplified offline continent and regional land silhouettes as [lon, lat][] rings.
 * Zero external GeoJSON dependencies.
 */
export const OFFLINE_REGION_POLYGONS: Readonly<
  Record<string, readonly (readonly [number, number])[]>
> = {
  north_america: [
    [-168, 66], [-161, 70], [-141, 70], [-126, 70], [-110, 69], [-95, 68],
    [-82, 62], [-78, 53], [-64, 60], [-55, 52], [-66, 44], [-71, 41],
    [-75, 35], [-81, 25], [-84, 30], [-90, 29], [-97, 26], [-96, 19],
    [-88, 21], [-83, 15], [-79, 9], [-83, 8], [-92, 14], [-105, 19],
    [-111, 24], [-117, 32], [-123, 38], [-125, 49], [-136, 58], [-152, 60],
    [-162, 55], [-166, 60], [-168, 66]
  ],
  greenland: [
    [-51, 60], [-42, 65], [-21, 70], [-18, 75], [-34, 75], [-55, 74],
    [-60, 68], [-51, 60]
  ],
  south_america: [
    [-79, 9], [-72, 12], [-61, 10], [-50, 2], [-35, -6], [-38, -14],
    [-41, -22], [-48, -28], [-53, -34], [-60, -39], [-66, -46], [-69, -54],
    [-74, -52], [-74, -40], [-71, -30], [-72, -18], [-81, -5], [-79, 9]
  ],
  europe: [
    [-9, 37], [-9, 43], [-2, 43], [-5, 48], [2, 51], [6, 53], [9, 55],
    [10, 58], [6, 60], [10, 64], [18, 69], [28, 71], [32, 68], [25, 65],
    [22, 60], [28, 60], [24, 57], [20, 54], [30, 55], [40, 54], [40, 46],
    [32, 46], [28, 41], [24, 38], [20, 40], [16, 42], [18, 40], [15, 38],
    [12, 43], [8, 44], [3, 43], [0, 38], [-5, 36], [-9, 37]
  ],
  uk_ireland: [
    [-6, 50], [-1, 51], [1, 52], [-1, 55], [-2, 58], [-5, 58],
    [-5, 54], [-6, 50]
  ],
  ireland: [
    [-10, 52], [-6, 52], [-6, 55], [-9, 55], [-10, 52]
  ],
  africa: [
    [-17, 15], [-16, 21], [-10, 30], [-6, 36], [10, 37], [12, 33],
    [25, 32], [32, 31], [35, 25], [43, 12], [51, 11], [45, 2], [40, -10],
    [35, -24], [28, -33], [18, -34], [14, -22], [12, -6], [8, 4],
    [0, 5], [-8, 5], [-15, 11], [-17, 15]
  ],
  madagascar: [
    [44, -25], [47, -25], [50, -15], [48, -12], [45, -16], [44, -25]
  ],
  asia: [
    [28, 41], [36, 42], [42, 47], [40, 55], [55, 68], [80, 72], [115, 72],
    [145, 71], [175, 66], [162, 58], [142, 55], [135, 44], [129, 36],
    [126, 38], [120, 40], [122, 31], [118, 24], [108, 21], [109, 12],
    [104, 10], [100, 14], [103, 1], [100, 5], [96, 16], [89, 22],
    [80, 14], [77, 8], [72, 20], [66, 25], [56, 26], [51, 25], [48, 29],
    [59, 22], [44, 13], [35, 28], [35, 36], [28, 37], [28, 41]
  ],
  japan: [
    [130, 31], [135, 34], [141, 36], [142, 41], [145, 44], [141, 45],
    [139, 39], [134, 35], [130, 33], [130, 31]
  ],
  indonesia_west: [
    [95, 5], [101, 0], [106, -6], [116, -8], [115, -7], [105, -5], [99, 2], [95, 5]
  ],
  borneo: [
    [109, 1], [115, 5], [119, 1], [116, -4], [110, -3], [109, 1]
  ],
  philippines: [
    [120, 18], [123, 15], [126, 7], [122, 8], [120, 14], [120, 18]
  ],
  australia: [
    [114, -22], [122, -17], [131, -12], [136, -12], [142, -11], [146, -18],
    [153, -27], [150, -37], [140, -38], [132, -32], [122, -34], [115, -34],
    [113, -26], [114, -22]
  ],
  new_zealand: [
    [167, -46], [171, -43], [174, -41], [178, -37], [173, -35], [172, -41],
    [167, -46]
  ],
  us_contiguous: [
    [-124.7, 48.4], [-117, 49], [-104, 49], [-95, 49], [-83, 46], [-79, 43],
    [-75, 45], [-67, 47], [-67, 44.5], [-70, 42], [-74, 40.5], [-76, 37],
    [-75.5, 35], [-81, 32], [-80, 25], [-82, 25.5], [-84, 30], [-90, 29],
    [-97, 26], [-104, 29.5], [-108, 31.3], [-114.8, 32.5], [-117.1, 32.5],
    [-120.6, 34.5], [-122.5, 37.8], [-124.5, 42], [-124.7, 48.4]
  ]
};

const REGION_POLYGON_KEYS: Readonly<Record<OdRegion, readonly string[]>> = {
  world: [
    "north_america",
    "greenland",
    "south_america",
    "europe",
    "uk_ireland",
    "ireland",
    "africa",
    "madagascar",
    "asia",
    "japan",
    "indonesia_west",
    "borneo",
    "philippines",
    "australia",
    "new_zealand"
  ],
  us: ["us_contiguous"],
  europe: ["europe", "uk_ireland", "ireland"],
  apac: ["asia", "japan", "indonesia_west", "borneo", "philippines", "australia", "new_zealand"]
};

function normalizeKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

function mercatorY(lat: number): number {
  const clamped = Math.max(MERCATOR_LAT_MIN, Math.min(MERCATOR_LAT_MAX, lat));
  const rad = (clamped * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

function projectLonLat(lon: number, lat: number, bounds: OdRegionBounds): [number, number] {
  const x = (lon - bounds.lonMin) / (bounds.lonMax - bounds.lonMin);
  const myMin = mercatorY(bounds.latMin);
  const myMax = mercatorY(bounds.latMax);
  const my = mercatorY(lat);
  const y = (myMax - my) / (myMax - myMin);
  return [x, y];
}

function fnv1a32(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function fallbackCoordsInBounds(key: string, bounds: OdRegionBounds, attempt = 0): [number, number] {
  const h1 = fnv1a32(`${key}#lon#${attempt}`);
  const h2 = fnv1a32(`${key}#lat#${attempt}`);
  const u = 0.12 + 0.76 * (h1 / 0xffffffff);
  const v = 0.12 + 0.76 * (h2 / 0xffffffff);
  const lon = bounds.lonMin + u * (bounds.lonMax - bounds.lonMin);
  const lat = bounds.latMin + v * (bounds.latMax - bounds.latMin);
  return [lon, lat];
}

function resolveDictionaryCoord(rawName: string): [number, number] | null {
  const norm = normalizeKey(rawName);
  if (!norm) return null;
  const direct = OFFLINE_HUB_COORDS[norm];
  if (direct) return [direct[0], direct[1]];
  const aliased = HUB_ALIASES[norm];
  if (aliased && OFFLINE_HUB_COORDS[aliased]) {
    const c = OFFLINE_HUB_COORDS[aliased];
    return [c[0], c[1]];
  }
  const stripped = norm.replace(/[.,]/g, "");
  if (stripped !== norm) {
    const sd = OFFLINE_HUB_COORDS[stripped];
    if (sd) return [sd[0], sd[1]];
    const sa = HUB_ALIASES[stripped];
    if (sa && OFFLINE_HUB_COORDS[sa]) {
      const c = OFFLINE_HUB_COORDS[sa];
      return [c[0], c[1]];
    }
  }
  return null;
}

function isValidLatLon(lat: number | null | undefined, lon: number | null | undefined): boolean {
  return (
    typeof lat === "number" &&
    typeof lon === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

interface InternalHubMeta {
  id: string;
  label: string;
  lon: number;
  lat: number;
  resolved: boolean;
  selfVolume: number;
}

/**
 * Computes an offline Origin-Destination flow network with Mercator-projected
 * coordinates, continent silhouettes, bidirectional quadratic Bézier arcs,
 * and hub inflow/outflow summaries.
 */
export function computeOdFlowMap(
  rows: readonly OdFlowInputRow[],
  options: OdFlowMapOptions = {}
): OdFlowMapResult {
  const region: OdRegion = options.region ?? "world";
  const bounds = REGION_BOUNDS[region];
  const topN = Math.max(1, Math.floor(options.topN ?? 40));
  const width = options.width && Number.isFinite(options.width) && options.width > 0 ? options.width : 1;
  const height = options.height && Number.isFinite(options.height) && options.height > 0 ? options.height : 1;
  const curvature =
    options.curvature !== undefined && Number.isFinite(options.curvature)
      ? options.curvature
      : 0.21;

  const hubMeta = new Map<string, InternalHubMeta>();
  const usedFallbackKeys: [number, number][] = [];

  const ensureHub = (
    rawName: string,
    explicitLat?: number | null,
    explicitLon?: number | null
  ): InternalHubMeta => {
    const id = normalizeKey(rawName);
    const existing = hubMeta.get(id);
    if (existing) {
      if (!existing.resolved && isValidLatLon(explicitLat, explicitLon)) {
        existing.lat = explicitLat!;
        existing.lon = explicitLon!;
        existing.resolved = true;
      }
      return existing;
    }

    let lon: number;
    let lat: number;
    let resolved = false;

    if (isValidLatLon(explicitLat, explicitLon)) {
      lon = explicitLon!;
      lat = explicitLat!;
      resolved = true;
    } else {
      const dict = resolveDictionaryCoord(rawName);
      if (dict) {
        lon = dict[0];
        lat = dict[1];
        resolved = true;
      } else {
        let attempt = 0;
        let candidate = fallbackCoordsInBounds(id, bounds, attempt);
        while (attempt < 16) {
          const [cx, cy] = projectLonLat(candidate[0], candidate[1], bounds);
          const collides = usedFallbackKeys.some(([ox, oy]) => Math.hypot(cx - ox, cy - oy) < 0.035);
          if (!collides) {
            usedFallbackKeys.push([cx, cy]);
            break;
          }
          attempt += 1;
          candidate = fallbackCoordsInBounds(id, bounds, attempt);
        }
        lon = candidate[0];
        lat = candidate[1];
        resolved = false;
      }
    }

    const meta: InternalHubMeta = {
      id,
      label: rawName.trim(),
      lon,
      lat,
      resolved,
      selfVolume: 0
    };
    hubMeta.set(id, meta);
    return meta;
  };

  interface AggArc {
    originId: string;
    destId: string;
    category: string | null;
    flow: number;
  }

  const arcAgg = new Map<string, AggArc>();
  let skippedRowCount = 0;
  let selfLoopFlow = 0;

  for (const row of rows) {
    const originRaw = typeof row.origin === "string" ? row.origin.trim() : "";
    const destRaw = typeof row.destination === "string" ? row.destination.trim() : "";
    if (!originRaw || !destRaw || !Number.isFinite(row.flow) || row.flow <= 0) {
      skippedRowCount += 1;
      continue;
    }

    const oHub = ensureHub(originRaw, row.originLat, row.originLon);
    const dHub = ensureHub(destRaw, row.destLat, row.destLon);

    if (oHub.id === dHub.id) {
      oHub.selfVolume += row.flow;
      selfLoopFlow += row.flow;
      continue;
    }

    const catTrim = typeof row.category === "string" ? row.category.trim() : "";
    const category = catTrim.length > 0 ? catTrim : null;
    const aggKey = `${oHub.id}\u0000${dHub.id}\u0000${category ?? ""}`;
    const existing = arcAgg.get(aggKey);
    if (existing) {
      existing.flow += row.flow;
    } else {
      arcAgg.set(aggKey, {
        originId: oHub.id,
        destId: dHub.id,
        category,
        flow: row.flow
      });
    }
  }

  const sortedAgg = Array.from(arcAgg.values()).sort((a, b) => {
    if (b.flow !== a.flow) return b.flow - a.flow;
    if (a.originId !== b.originId) return a.originId < b.originId ? -1 : 1;
    if (a.destId !== b.destId) return a.destId < b.destId ? -1 : 1;
    const ca = a.category ?? "";
    const cb = b.category ?? "";
    return ca < cb ? -1 : ca > cb ? 1 : 0;
  });

  const totalFlow = sortedAgg.reduce((acc, a) => acc + a.flow, 0);
  const totalArcsBeforeTopN = sortedAgg.length;
  const keptAgg = sortedAgg.slice(0, topN);
  const displayedFlow = keptAgg.reduce((acc, a) => acc + a.flow, 0);

  const projCache = new Map<string, [number, number]>();
  const getProj = (meta: InternalHubMeta): [number, number] => {
    const cached = projCache.get(meta.id);
    if (cached) return cached;
    const p = projectLonLat(meta.lon, meta.lat, bounds);
    projCache.set(meta.id, p);
    return p;
  };

  const hubInflow = new Map<string, number>();
  const hubOutflow = new Map<string, number>();
  const activeHubIds = new Set<string>();

  const arcs: OdFlowArc[] = keptAgg.map((agg, idx) => {
    const oMeta = hubMeta.get(agg.originId)!;
    const dMeta = hubMeta.get(agg.destId)!;
    const [x1, y1] = getProj(oMeta);
    const [x2, y2] = getProj(dMeta);

    activeHubIds.add(oMeta.id);
    activeHubIds.add(dMeta.id);
    hubOutflow.set(oMeta.id, (hubOutflow.get(oMeta.id) ?? 0) + agg.flow);
    hubInflow.set(dMeta.id, (hubInflow.get(dMeta.id) ?? 0) + agg.flow);

    // Compute aspect-aware perpendicular clockwise control point in normalized [0, 1] space
    const dx = x2 - x1;
    const dy = y2 - y1;
    const sdx = dx * width;
    const sdy = dy * height;
    const slen = Math.hypot(sdx, sdy);
    const chordLength = Math.hypot(dx, dy);

    const mx = 0.5 * (x1 + x2);
    const my = 0.5 * (y1 + y2);

    let cx = mx;
    let cy = my;
    if (slen > 1e-9) {
      // Clockwise normal in SVG top-down coordinates (+x right, +y down): (-sdy, sdx)
      const pnx = -sdy / slen;
      const pny = sdx / slen;
      const offsetPx = slen * curvature;
      cx = mx + (pnx * offsetPx) / width;
      cy = my + (pny * offsetPx) / height;
    }

    return {
      id: `${agg.originId}->${agg.destId}:${agg.category ?? "_"}`,
      originId: oMeta.id,
      originLabel: oMeta.label,
      destinationId: dMeta.id,
      destinationLabel: dMeta.label,
      category: agg.category,
      flow: agg.flow,
      share: totalFlow > 0 ? agg.flow / totalFlow : 0,
      rank: idx + 1,
      x1,
      y1,
      cx,
      cy,
      x2,
      y2,
      chordLength
    };
  });

  const hubs: OdHubNode[] = Array.from(activeHubIds)
    .map((id) => {
      const meta = hubMeta.get(id)!;
      const [x, y] = getProj(meta);
      const inflow = hubInflow.get(id) ?? 0;
      const outflow = hubOutflow.get(id) ?? 0;
      const inBounds =
        meta.lon >= bounds.lonMin &&
        meta.lon <= bounds.lonMax &&
        meta.lat >= bounds.latMin &&
        meta.lat <= bounds.latMax;
      return {
        id: meta.id,
        label: meta.label,
        lon: meta.lon,
        lat: meta.lat,
        x,
        y,
        inflow,
        outflow,
        totalVolume: inflow + outflow,
        netFlow: inflow - outflow,
        selfVolume: meta.selfVolume,
        resolved: meta.resolved,
        inBounds
      };
    })
    .sort((a, b) => {
      if (b.totalVolume !== a.totalVolume) return b.totalVolume - a.totalVolume;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  const unresolvedHubCount = hubs.filter((h) => !h.resolved).length;

  const polygons: OdProjectedPolygon[] = REGION_POLYGON_KEYS[region].map((key) => ({
    id: key,
    points: OFFLINE_REGION_POLYGONS[key].map(([lon, lat]) => projectLonLat(lon, lat, bounds))
  }));

  return {
    region,
    bounds,
    hubs,
    arcs,
    polygons,
    totalFlow,
    displayedFlow,
    totalArcsBeforeTopN,
    skippedRowCount,
    selfLoopFlow,
    unresolvedHubCount
  };
}
