// The IGN's buildings over France (docs/ANALYSE-IGN-LIDAR.md I5): the BD TOPO's footprints and measured heights in the
// scenery instead of OpenStreetMap's — its `hauteur` from the ground to the roof (photogrammetry, the LiDAR), set for 92 %
// of Paris's buildings, where OSM's are often a guess from the levels or none at all. Against the LiDAR's surface less its
// ground (MNS − MNT, the median over each footprint), measured 2026-10-23: 0.9–2.0 m median off for the BD TOPO, 2.7–5.6 m
// for OSM (Nantes, Saint-Lô, Paris's Front de Seine). The roads, the water, the airfields stay OSM's.
//
// The Géoplateforme's vector tiles (TMS, XYZ rows despite the name, z 15 the buildings' first level; CORS open, kept 21 days by
// the browser): a z 15 tile is 0.8 km at 49°, ~300 KB and ~1 000 buildings in Paris, a few dozen KB in the country. A
// building across two tiles comes in both, cut with a margin: each copy clipped to its own tile's square, the two prisms meet
// at the edge.

import { inLuxembourg } from "./national-borders";

/** a vector tile's point (tile units) */
export interface Point {
  x: number;
  y: number;
}
type Properties = Record<string, unknown>;

/** the buildings' tiles' level */
export const BDTOPO_Z = 15;

/** Authored clearances for surveyed footprints with no min_height. Pomier, OSM way
 * 907700993 (© OpenStreetMap contributors), 19 Dec 2026: the road follows a cadastral
 * boundary. The narrow link and a strip of the west wing span it. Clearance estimated
 * from the reference, not a surveyed vehicle limit. Match the actual z15 geometry
 * before editing it: a changed survey must not get a cut at an unrelated corner. */
export const passageRevision = (x: number, y: number) => (x === 16760 && y === 11885 ? "p2" : "");

export function buildingPassages(x: number, y: number, layer: import("@mapbox/vector-tile").VectorTileLayer) {
  if (!passageRevision(x, y)) return;
  const link = "BATIMENT0000000314315420",
    wing = "BATIMENT0000000314315423";
  const source = new Map<string, Point[]>();
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i),
      id = f.properties.cleabs;
    if (id !== link && id !== wing) continue;
    const rings = f.loadGeometry();
    if (f.type !== 3 || f.extent !== 4096 || rings.length !== 1 || !bdtopoStands(f.properties) || bdtopoHeight(f.properties) < 9) return;
    source.set(id, rings[0]!);
  }
  const passage = source.get(link),
    west = source.get(wing);
  if (!passage || !west) return;
  const matches = (ring: Point[], coords: string) => ring.map((p) => `${p.x},${p.y}`).join(" ") === coords;
  if (
    !matches(passage, "861,1032 883,1037 876,1073 856,1048 861,1032") ||
    !matches(west, "712,979 782,1030 802,999 829,1014 876,1073 846,1102 815,1075 806,1086 700,1027 705,1018 695,1012 712,979")
  )
    return;
  // Give the whole span one ground sample and one soffit. The new shared edge
  // follows the west jamb. Keep the two original cadastral ranks and outer walls.
  const front = { x: 861, y: 1087.5 },
    back = { x: 844, y: 1059 };
  const upper = [...passage.slice(0, 3), front, back, ...passage.slice(3)];
  const side = [...west.slice(0, 4), passage[3]!, back, front, ...west.slice(5)];
  return new Map([
    [link, { rings: [upper], low: 4.5 }],
    [wing, { rings: [side], low: 0 }],
  ]);
}
/** the IGN's box (earth-tiles.ts ORTHO_BOX — copied: that module is the renderer's, too heavy for a worker or the zones; tests/
 *  cell-overture.test.ts holds the two equal). A rectangle: Belgium, Luxembourg, Catalonia and Cornwall are in it, the BD TOPO empty
 *  there (PLAN-J8 J8-7: the cells fall back on Overture's) */
export const BDTOPO_BOX = { west: -5.6, east: 9.8, south: 41.2, north: 51.2 } as const;
/** whether a z 15 cell's centre is in the IGN's box (the BD TOPO asked first) */
export function inBdtopoBox(x: number, y: number, z = BDTOPO_Z): boolean {
  const n = 2 ** z;
  const lon = ((x + 0.5) / n) * 360 - 180;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) / (Math.PI / 180);
  return lon > BDTOPO_BOX.west && lon < BDTOPO_BOX.east && lat > BDTOPO_BOX.south && lat < BDTOPO_BOX.north && !inLuxembourg(lat, lon);
}
export const bdtopoUrl = (x: number, y: number) => `https://data.geopf.fr/tms/1.0.0/BDTOPO/${BDTOPO_Z}/${x}/${y}.pbf`;
/** a storey [m] (a building whose height is missing: its storeys' count, else OSM's default) */
const STOREY = 3;
const DEFAULT_HEIGHT = 6;

/** whether a building stands (not destroyed, nor a ruin, nor a project) */
export function bdtopoStands(p: Properties): boolean {
  const s = String(p.etat_de_l_objet ?? "En service");
  return s !== "Détruit" && s !== "En ruine" && s !== "En projet";
}
/** a building's height [m]: its measured `hauteur`, else its storeys', else OSM's default — clamped as OSM's */
export function bdtopoHeight(p: Properties): number {
  const h = typeof p.hauteur === "number" && Number.isFinite(p.hauteur) && p.hauteur > 0 ? p.hauteur : null;
  const levels = typeof p.nombre_d_etages === "number" && p.nombre_d_etages > 0 ? p.nombre_d_etages * STOREY + 1 : null;
  return Math.min(500, Math.max(2, h ?? levels ?? DEFAULT_HEIGHT));
}

/** a ring (tile units, closed) clipped to the tile's square [0, e]² (Sutherland–Hodgman: the square convex — a concave ring
 *  may keep a sliver along an edge, its area none); fewer than 3 corners left: [] */
export function clipRing(ring: Point[], e: number): Point[] {
  let pts = ring.length > 1 && ring[0]!.x === ring.at(-1)!.x && ring[0]!.y === ring.at(-1)!.y ? ring.slice(0, -1) : ring.slice();
  const edges: [(p: Point) => number][] = [[(p) => p.x], [(p) => e - p.x], [(p) => p.y], [(p) => e - p.y]];
  for (const [side] of edges) {
    if (pts.length < 3) return [];
    const out: Point[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!,
        b = pts[(i + 1) % pts.length]!;
      const da = side(a),
        db = side(b);
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      }
    }
    pts = out;
  }
  if (pts.length < 3) return [];
  return [...pts, pts[0]!];
}

// (PLAN-PONT-ROUTES-AAA, the bridges' real decks — 25 Nov 2026) The BD TOPO's sections carry a 3D geometry — each vertex's altitude
// over the IGN69 levelling (the sea's, mean sea level: the geoid's N to add for the ellipsoid) —, but its vector tiles (the TMS above)
// are 2D: their properties name the altimetric method (« Z corrigé ») and precision, never the heights. The Géoplateforme's WFS hands
// the same sections with their Z (GeoJSON [lon, lat, z]; -1000 where the survey has none). One request a z 14 tile — the street
// cells' preparation unit — for the sections over the ground (bridges: position_par_rapport_au_sol > 0), roads and railways together,
// their cleabs and geometry alone: ~10–35 kB in a city (Nantes 13 kB, central Paris 35 kB for 88 sections), none in the country.
// Read on 24 Nov 2026: Pont de Cheviré's three sections rise 10 → 60.7 → 10 m over 1.5 km, continuous from one section to the next.

/** the BD TOPO's bridge sections with their heights over a z 14 tile (the WFS: GeoJSON, both typenames in one query) */
export function bdtopoDecksUrl(x14: number, y14: number): string {
  const n = 2 ** 14;
  const lat = (t: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * t) / n))) / (Math.PI / 180);
  const w = ((x14 / n) * 360 - 180).toFixed(6),
    e = (((x14 + 1) / n) * 360 - 180).toFixed(6),
    no = lat(y14).toFixed(6),
    s = lat(y14 + 1).toFixed(6);
  // (CQL's BBOX in EPSG:4326's own axis order: latitude first)
  const f = encodeURIComponent(`position_par_rapport_au_sol>'0' AND BBOX(geometrie,${s},${w},${no},${e})`);
  return (
    "https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature" +
    "&TYPENAMES=(BDTOPO_V3:troncon_de_route)(BDTOPO_V3:troncon_de_voie_ferree)&OUTPUTFORMAT=application/json" +
    `&PROPERTYNAME=(cleabs,geometrie)(cleabs,geometrie)&CQL_FILTER=${f};${f}`
  );
}

/** a section's vertices: longitude, latitude [°], its altitude over the sea [m] (NaN: none surveyed) */
export type DeckLine = [number, number, number][];

/**
 * The WFS's answer as each section's 3D lines by its cleabs (the vector tiles' own identity): the survey's -1000 (and any absurd
 * value: under -50 m or over 9 000 m) taken as none (NaN). A section with no height at all is left out. Malformed: an empty map.
 */
export function parseBdtopoDecks(json: unknown): Map<string, DeckLine[]> {
  const out = new Map<string, DeckLine[]>();
  const feats = (json as { features?: unknown } | null)?.features;
  if (!Array.isArray(feats)) return out;
  for (const f of feats as { properties?: { cleabs?: unknown }; geometry?: { type?: string; coordinates?: unknown } }[]) {
    const id = typeof f?.properties?.cleabs === "string" ? f.properties.cleabs : null;
    const g = f?.geometry;
    if (!id || !g) continue;
    const lines = (
      g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? (g.coordinates as unknown[]) : []
    ) as unknown[];
    for (const line of lines) {
      if (!Array.isArray(line)) continue;
      const pts: DeckLine = [];
      for (const c of line as unknown[]) {
        if (!Array.isArray(c) || typeof c[0] !== "number" || typeof c[1] !== "number") continue;
        const z = typeof c[2] === "number" && c[2] > -50 && c[2] < 9000 ? c[2] : Number.NaN;
        pts.push([c[0], c[1], z]);
      }
      if (pts.length < 2 || !pts.some((p) => Number.isFinite(p[2]))) continue;
      (out.get(id) ?? out.set(id, []).get(id)!).push(pts);
    }
  }
  return out;
}

// One hydrographic survey per z12 square, shared by the scene (z14), imagery and relief.
// The IGN supplies a class, not an exact wetted width. Keep polygons and explicit OSM widths.
export function hydroUrl(x: number, y: number, z: number): string {
  const scale = 2 ** (z - 12);
  const a = Math.floor(x / scale),
    b = Math.floor(y / scale);
  const lat = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - v / 2048))) * 180) / Math.PI;
  const box = [lat(b + 1), (a * 360) / 4096 - 180, lat(b), ((a + 1) * 360) / 4096 - 180].map((v) => v.toFixed(7));
  return (
    "https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:troncon_hydrographique" +
    "&OUTPUTFORMAT=application/json&PROPERTYNAME=geometrie,classe_de_largeur,persistance,cpx_toponyme_de_cours_d_eau,position_par_rapport_au_sol" +
    "&COUNT=1000&BBOX=" +
    box.join(",") +
    ",urn:ogc:def:crs:EPSG::4326&srsName=EPSG:4326"
  );
}

/** Tile coordinates (fraction of the source MVT, not the output sub-tile). */
export type HydroWidth = (u: number, v: number, name: unknown) => number | undefined;
type HydroSegment = { ax: number; ay: number; dx: number; dy: number; len2: number; name: string; width: number };
const hydroName = (s: unknown) => (typeof s === "string" ? s.trim().toLowerCase() : "");

/** Index the survey once per z12 square. Local Web Mercator distances corrected at the
 * square's latitude. The narrow search radius avoids importing a neighbouring arm's class. */
export function hydroIndex(json: unknown, x12: number, y12: number): HydroWidth {
  const scale = 40075016.7 / 4096 / Math.cosh(Math.PI * (1 - y12 / 2048));
  const grid = new Map<number, HydroSegment[]>();
  const features = (json as { features?: unknown })?.features;
  if (!Array.isArray(features)) throw new Error("Missing IGN hydrography");
  const cell = (m: number) => Math.floor(m / 64);
  for (const f of features) {
    const p = f?.properties,
      g = f?.geometry;
    if (p?.position_par_rapport_au_sol !== "0" || g?.type !== "LineString" || !Array.isArray(g.coordinates)) continue;
    const width =
      p.classe_de_largeur === "Entre 0 et 5 m"
        ? p.persistance === "Intermittent"
          ? 1.5
          : 3
        : p.classe_de_largeur === "Entre 5 et 15 m"
          ? 10
          : 0;
    if (!width) continue;
    const name = hydroName(p.cpx_toponyme_de_cours_d_eau);
    let ax = NaN,
      ay = NaN;
    for (const c of g.coordinates) {
      if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) {
        ax = NaN;
        continue;
      }
      const bx = (((c[0] + 180) * 4096) / 360 - x12) * scale;
      const by = ((1 - Math.asinh(Math.tan((c[1] * Math.PI) / 180)) / Math.PI) * 2048 - y12) * scale;
      const dx = bx - ax,
        dy = by - ay,
        len2 = dx * dx + dy * dy;
      if (len2 > 0 && len2 < 1e8) {
        // A named reach may diverge near a covered section. Only carry its class across
        // a short gap if the nearest surveyed line agrees, never to an unrelated stream.
        const margin = name ? 64 : 4;
        const segment = { ax, ay, dx, dy, len2, name, width };
        for (let j = cell(Math.max(-32, Math.min(ay, by) - margin)); j <= cell(Math.min(scale + 32, Math.max(ay, by) + margin)); j++)
          for (let i = cell(Math.max(-32, Math.min(ax, bx) - margin)); i <= cell(Math.min(scale + 32, Math.max(ax, bx) + margin)); i++) {
            const key = j * 256 + i;
            const bucket = grid.get(key);
            if (bucket) bucket.push(segment);
            else grid.set(key, [segment]);
          }
      }
      ax = bx;
      ay = by;
    }
  }
  return (u, v, rawName) => {
    const x = u * scale,
      y = v * scale;
    const bucket = grid.get(cell(y) * 256 + cell(x));
    if (!bucket) return;
    const name = hydroName(rawName);
    let best = 64 ** 2,
      width: number | undefined;
    for (const s of bucket) {
      const a = x - s.ax,
        b = y - s.ay;
      const t = Math.max(0, Math.min(1, (a * s.dx + b * s.dy) / s.len2));
      const d = (a - t * s.dx) ** 2 + (b - t * s.dy) ** 2;
      if (d < best) {
        best = d;
        width = name && s.name ? (name === s.name ? s.width : undefined) : d <= 16 ? s.width : undefined;
      }
    }
    return width;
  };
}

// Short-lived worker index above the persistent tile/zone cache. Misses retry after
// a cooldown so an unavailable WFS cannot stall every child of a relief tile.
const surveys = new Map<string, { until: number; index: Promise<HydroWidth | undefined> }>();
export async function hydroForTile(
  x: number,
  y: number,
  z: number,
  load: (url: string) => Promise<unknown> = loadHydro,
): Promise<HydroWidth | undefined> {
  if (z < 12 || !inBdtopoBox(x, y, z)) return;
  const url = hydroUrl(x, y, z),
    scale = 2 ** (z - 12),
    a = Math.floor(x / scale),
    b = Math.floor(y / scale);
  let entry = surveys.get(url);
  if (!entry || entry.until < Date.now()) {
    const next = {
      until: Date.now() + 600000,
      index: load(url)
        .then((j) => hydroIndex(j, a, b))
        .catch(() => {
          next.until = Date.now() + 30000;
          return undefined;
        }),
    };
    surveys.set(url, next);
    entry = next;
    if (surveys.size > 24) surveys.delete(surveys.keys().next().value!);
  }
  const query = await entry.index;
  return query ? (u, v, name) => query((x + u) / scale - a, (y + v) / scale - b, name) : undefined;
}
async function loadHydro(url: string): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(4500) });
  if (!r.ok) throw new Error(`IGN hydrography ${r.status}`);
  return r.json();
}
