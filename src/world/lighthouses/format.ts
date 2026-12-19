// The lighthouses' tiles (docs/PLAN-PHARES-AAA.md PH0): what scripts/build-lighthouses.ts writes into assets/lighthouses/v1/ —
// 5° × 5° tiles as the runways' (served at lighthouses/v1/) — and the world's layer reads. One record a lighthouse, fused from
// OpenStreetMap (ODbL: positions, sectors, the tower's colours) and Wikidata (CC0: the light's notation, focal height, range,
// height), each field's source kept (the fiche says where it comes from). Pure.

/** A light of the lighthouse: its notation (canonical, src/world/lighthouses/character.ts), its sequence when the source gave one,
 *  its nominal range [nmi], its focal height [m over the sea], a sector [°, bearings FROM SEAWARD — towards the light — clockwise
 *  from start to end, as the lists of lights give them], obscured (1: a sector where the light is hidden). */
export interface LightRec {
  c: string;
  q?: string;
  r?: number;
  f?: number;
  a?: [number, number];
  x?: 1;
}

/** A lighthouse. */
export interface LighthouseRec {
  /** its id: `n123` / `w123` / `r123` (OSM node, way, relation) or `Q123` (Wikidata alone) */
  i: string;
  /** its name */
  n?: string;
  /** its place [°, WGS84 geodetic] */
  la: number;
  lo: number;
  /** its Wikidata item */
  w?: string;
  /** the tower's height [m, from its foot] */
  h?: number;
  /** the light's focal height [m over the sea] */
  f?: number;
  /** its lights (sectors); none: no light known */
  L?: LightRec[];
  /** 1: no longer lit (disused, extinguished, ruins, demolished) */
  d?: 1;
  /** the tower's description (OSM lighthouse:shape, seamark:landmark:category, tower:construction) */
  sh?: string;
  /** the tower's colours (OSM seamark:landmark:colour, `white;red`) and their pattern (`horizontal`) */
  co?: string;
  pa?: string;
  /** the year it was lit / built */
  y?: number;
  /** the sources: position, light, height, focal — `o` OSM, `w` Wikidata, `-` none (4 letters) */
  s: string;
}

export interface LighthouseTile {
  v: 1;
  items: LighthouseRec[];
}

export interface LighthouseIndex {
  v: 1;
  /** the sources' snapshots (UTC) */
  osm: string;
  wikidata: string;
  attribution: string;
  license: string;
  count: number;
  /** the tiles and their counts */
  tiles: Record<string, number>;
}

/** The tile's key of a place (5° × 5°, its south-west corner). */
export function tileKey(lat: number, lon: number): string {
  return `t${Math.floor(lat / 5) * 5}_${Math.floor(lon / 5) * 5}`;
}

export const LIGHTHOUSES_ATTRIBUTION = "© OpenStreetMap contributors (ODbL 1.0) · Wikidata (CC0) · https://www.openstreetmap.org/copyright";
export const LIGHTHOUSES_LICENSE = "https://opendatacommons.org/licenses/odbl/1-0/";
