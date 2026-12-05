// The GIS viewer's reference systems (docs/PLAN-GIS-VIEWER-AAA.md §3 « Géoréférencement de bout en bout »). Inside the
// viewer every place is a named geodetic longitude and latitude on WGS84 [°] (and an ellipsoidal height [m] when known);
// the sources' systems are converted at their boundary, here. Pure.
//
// - EPSG:3857 (Web Mercator, spherical on WGS84's semi-major axis): the tiles of WMTS/XYZ and of the WMS asked tile by tile.
// - EPSG:4326 and CRS:84: the same geodetic degrees, axis order apart — WMS 1.3.0 with EPSG:4326 takes latitude first,
//   CRS:84 and WMS 1.1.1 (SRS=EPSG:4326) longitude first (OGC 06-042 §6.7.3, annex B). The one trap of the protocol.

export const MERC_R = 6378137;
/** Web Mercator's latitude limit [°] */
export const MERC_LAT = 85.0511287798066;
const D = Math.PI / 180;

export interface LonLatBox {
  /** west, south, east, north [°]; east < west when the box crosses the antimeridian */
  w: number;
  s: number;
  e: number;
  n: number;
}

/** Longitude, latitude [°] → EPSG:3857 metres. */
export function toMerc(lon: number, lat: number): [number, number] {
  const la = Math.max(-MERC_LAT, Math.min(MERC_LAT, lat));
  return [MERC_R * lon * D, MERC_R * Math.log(Math.tan(Math.PI / 4 + (la * D) / 2))];
}
/** EPSG:3857 metres → longitude, latitude [°]. */
export function fromMerc(x: number, y: number): [number, number] {
  return [x / MERC_R / D, (2 * Math.atan(Math.exp(y / MERC_R)) - Math.PI / 2) / D];
}

/** A Web Mercator tile's box in EPSG:3857 metres: [minx, miny, maxx, maxy] (XYZ rows from the north). */
export function tileMerc(z: number, x: number, y: number): [number, number, number, number] {
  const W = 2 * Math.PI * MERC_R;
  const size = W / 2 ** z;
  const minx = -W / 2 + x * size,
    maxy = W / 2 - y * size;
  return [minx, maxy - size, minx + size, maxy];
}

/** A Web Mercator tile's box in degrees. */
export function tileLonLat(z: number, x: number, y: number): LonLatBox {
  const [x0, y0, x1, y1] = tileMerc(z, x, y);
  const [w, s] = fromMerc(x0, y0);
  const [e, n] = fromMerc(x1, y1);
  return { w, s, e, n };
}

/** The tiles of a level over a box (the antimeridian's crossing split), at most `max` (the coarsest first is the caller's). */
export function tilesOver(b: LonLatBox, z: number, max = 4096): { z: number; x: number; y: number }[] {
  const n = 2 ** z;
  const col = (lon: number) => Math.floor(((lon + 180) / 360) * n);
  const row = (lat: number) => {
    const la = Math.max(-MERC_LAT, Math.min(MERC_LAT, lat)) * D;
    return Math.floor(((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n);
  };
  const spans =
    b.e >= b.w
      ? [[b.w, b.e]]
      : [
          [b.w, 180],
          [-180, b.e],
        ];
  const out: { z: number; x: number; y: number }[] = [];
  const y0 = Math.max(0, row(b.n)),
    y1 = Math.min(n - 1, row(b.s));
  for (const [w, e] of spans) {
    const x0 = Math.max(0, col(w!)),
      x1 = Math.min(n - 1, col(e! - 1e-12));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        out.push({ z, x, y });
        if (out.length >= max) return out;
      }
  }
  return out;
}

export type WmsVersion = "1.1.1" | "1.3.0";

/** Whether a WMS CRS takes latitude first in its BBOX (1.3.0's EPSG:4326 and the geographic EPSG codes it lists). */
export function latFirst(version: WmsVersion, crs: string): boolean {
  if (version !== "1.3.0") return false;
  const c = crs.toUpperCase();
  return c === "EPSG:4326" || c === "EPSG:4258" || c === "EPSG:4171";
}

/** A WMS GetMap BBOX value for a box in the given CRS (only the systems the viewer asks: EPSG:3857, EPSG:4326, CRS:84). */
export function wmsBbox(version: WmsVersion, crs: string, b: { minx: number; miny: number; maxx: number; maxy: number }): string {
  const f = (v: number) => (Math.abs(v) < 1e-9 ? "0" : String(Math.round(v * 1e9) / 1e9));
  return latFirst(version, crs) ? [b.miny, b.minx, b.maxy, b.maxx].map(f).join(",") : [b.minx, b.miny, b.maxx, b.maxy].map(f).join(",");
}

/** The CRS the viewer asks a WMS in, among those it lists: Web Mercator first (the tiles' own), then the geographic ones. */
export function pickCrs(listed: readonly string[]): "EPSG:3857" | "EPSG:4326" | "CRS:84" | null {
  const up = new Set(listed.map((c) => c.toUpperCase()));
  if (up.has("EPSG:3857") || up.has("EPSG:900913") || up.has("EPSG:102100")) return "EPSG:3857";
  if (up.has("EPSG:4326")) return "EPSG:4326";
  if (up.has("CRS:84")) return "CRS:84";
  return null;
}

/** The box's centre [lon, lat] (the shorter way round across the antimeridian). */
export function boxCentre(b: LonLatBox): [number, number] {
  const e = b.e >= b.w ? b.e : b.e + 360;
  let lon = (b.w + e) / 2;
  if (lon > 180) lon -= 360;
  return [lon, (b.s + b.n) / 2];
}

/** The box's width [° of longitude] (across the antimeridian too). */
export const boxWidth = (b: LonLatBox) => (b.e >= b.w ? b.e - b.w : b.e + 360 - b.w);

/** The smallest box holding points [lon, lat]: across the antimeridian when that is narrower. */
export function boxOf(points: Iterable<readonly [number, number]>): LonLatBox | null {
  let s = Infinity,
    n = -Infinity,
    w = Infinity,
    e = -Infinity,
    w2 = Infinity,
    e2 = -Infinity,
    any = false;
  for (const [lon, lat] of points) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    any = true;
    s = Math.min(s, lat);
    n = Math.max(n, lat);
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    // (the same longitudes on 0…360: a box across the antimeridian is narrow there)
    const l2 = lon < 0 ? lon + 360 : lon;
    w2 = Math.min(w2, l2);
    e2 = Math.max(e2, l2);
  }
  if (!any) return null;
  if (e2 - w2 < e - w - 1e-9) {
    const W = w2 > 180 ? w2 - 360 : w2,
      E = e2 > 180 ? e2 - 360 : e2;
    return { w: W, s, e: E, n };
  }
  return { w, s, e, n };
}

/** Two boxes' union (the narrower way round). */
export function boxUnion(a: LonLatBox | null, b: LonLatBox | null): LonLatBox | null {
  if (!a) return b;
  if (!b) return a;
  const pts: [number, number][] = [];
  for (const x of [a, b]) {
    pts.push([x.w, x.s], [x.e, x.n]);
    // (the middle too: a box across the antimeridian keeps its side)
    const [cl, cb] = boxCentre(x);
    pts.push([cl, cb]);
  }
  return boxOf(pts);
}

/** Whether a point [lon, lat] is in the box. */
export function inBox(b: LonLatBox, lon: number, lat: number): boolean {
  if (lat < b.s || lat > b.n) return false;
  return b.e >= b.w ? lon >= b.w && lon <= b.e : lon >= b.w || lon <= b.e;
}

/** Whether two boxes overlap. */
export function boxesMeet(a: LonLatBox, b: LonLatBox): boolean {
  if (a.n < b.s || b.n < a.s) return false;
  const spans = (x: LonLatBox): [number, number][] =>
    x.e >= x.w
      ? [[x.w, x.e]]
      : [
          [x.w, 180],
          [-180, x.e],
        ];
  for (const [w1, e1] of spans(a)) for (const [w2, e2] of spans(b)) if (w1 <= e2 && w2 <= e1) return true;
  return false;
}
