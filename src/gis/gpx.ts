// The GIS viewer's GPX and CSV readers (docs/PLAN-GIS-VIEWER-AAA.md §10, E4): each turned into a GeoJSON FeatureCollection, read
// then as any GeoJSON (gis/geojson.ts) and kept as such with the project. Pure, under `bun test` too.
//
// GPX 1.0/1.1: waypoints (wpt) as points, routes (rte) and tracks (trk: a line per segment, a MultiLineString for several) as
// lines; name, desc, ele, time, type, sym as attributes. Heights (`ele`) are over the sea in GPX (WGS84 geoid): kept as an
// attribute, never as the point's height — the features lie on the ground, as a KML's clampToGround.
// CSV: its separator found (`,` `;` tab `|`), quotes read (RFC 4180, doubled quotes, line breaks inside), its places by a pair of
// columns (lat/latitude/y… and lon/lng/longitude/x…: decimal degrees, a comma decimal too) or a WKT column (wkt, geometry, geom,
// the_geom: POINT, LINESTRING, POLYGON and their MULTI, with Z/M dropped). The other columns are its attributes.

import { attr, descendants, kids, parseXml, text, type XmlNode } from "./xml";

type Pos = [number, number];
type GeoJsonGeometry =
  | { type: "Point"; coordinates: Pos }
  | { type: "LineString"; coordinates: Pos[] }
  | { type: "MultiLineString"; coordinates: Pos[][] }
  | { type: "Polygon"; coordinates: Pos[][] }
  | { type: "MultiPoint"; coordinates: Pos[] }
  | { type: "MultiPolygon"; coordinates: Pos[][][] };
interface Feature {
  type: "Feature";
  properties: Record<string, string | number>;
  geometry: GeoJsonGeometry | null;
}
export interface FeatureCollection {
  type: "FeatureCollection";
  name?: string;
  features: Feature[];
}

export class FormatError extends Error {}

const okPos = (lon: number, lat: number) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

// ---------------------------------------------------------------- GPX

/** Whether a text is a GPX document. */
export function isGpx(t: string): boolean {
  return /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<gpx[\s>]/i.test(t.slice(0, 4096));
}

/** A GPX document as a GeoJSON FeatureCollection (its name from its metadata). */
export function gpxToGeoJson(src: string): FeatureCollection {
  const root = parseXml(src);
  const gpx = root.local === "gpx" ? root : root.children.find((c) => c.local === "gpx");
  if (!gpx) throw new FormatError("not a GPX document");
  const pt = (n: XmlNode): Pos | null => {
    const lat = Number(attr(n, "lat")),
      lon = Number(attr(n, "lon"));
    return okPos(lon, lat) ? [lon, lat] : null;
  };
  const props = (n: XmlNode, kind: string) => {
    const p: Record<string, string | number> = { kind };
    for (const k of ["name", "desc", "cmt", "type", "sym", "time"]) {
      const v = text(n.children.find((c) => c.local === k));
      if (v) p[k] = v;
    }
    const ele = Number(text(n.children.find((c) => c.local === "ele")));
    if (text(n.children.find((c) => c.local === "ele")) && Number.isFinite(ele)) p.ele = ele;
    return p;
  };
  const features: Feature[] = [];
  for (const w of kids(gpx, "wpt")) {
    const p = pt(w);
    if (p) features.push({ type: "Feature", properties: props(w, "waypoint"), geometry: { type: "Point", coordinates: p } });
  }
  for (const r of kids(gpx, "rte")) {
    const line = kids(r, "rtept")
      .map(pt)
      .filter((p): p is Pos => !!p);
    if (line.length >= 2)
      features.push({ type: "Feature", properties: props(r, "route"), geometry: { type: "LineString", coordinates: line } });
  }
  for (const t of kids(gpx, "trk")) {
    const segs = kids(t, "trkseg")
      .map((s) =>
        kids(s, "trkpt")
          .map(pt)
          .filter((p): p is Pos => !!p),
      )
      .filter((s) => s.length >= 2);
    if (!segs.length) continue;
    const p = props(t, "track");
    p.points = segs.reduce((n, s) => n + s.length, 0);
    features.push({
      type: "Feature",
      properties: p,
      geometry: segs.length === 1 ? { type: "LineString", coordinates: segs[0]! } : { type: "MultiLineString", coordinates: segs },
    });
  }
  const meta = gpx.children.find((c) => c.local === "metadata");
  const name = text(meta?.children.find((c) => c.local === "name")) || text(gpx.children.find((c) => c.local === "name"));
  if (!features.length && !descendants(gpx, "wpt").length) throw new FormatError("a GPX without a waypoint, route or track");
  return { type: "FeatureCollection", ...(name ? { name } : {}), features };
}

// ---------------------------------------------------------------- WKT

/** A WKT geometry as GeoJSON (POINT, LINESTRING, POLYGON, MULTIPOINT, MULTILINESTRING, MULTIPOLYGON; Z and M dropped), or null. */
export function wktToGeometry(wkt: string): GeoJsonGeometry | null {
  const m = /^\s*(?:SRID=\d+;\s*)?([A-Za-z]+)\s*(?:ZM|Z|M)?\s*(\(.*\))\s*$/s.exec(wkt);
  if (!m) return null;
  const type = m[1]!.toUpperCase();
  // (the parentheses as nested arrays of positions)
  let i = 0;
  const s = m[2]!;
  const list = (): unknown[] => {
    const out: unknown[] = [];
    i++; // (
    let num = "";
    let pos: number[] = [];
    const flushNum = () => {
      if (num) pos.push(Number(num));
      num = "";
    };
    const flushPos = () => {
      flushNum();
      if (pos.length) out.push(pos);
      pos = [];
    };
    while (i < s.length) {
      const c = s[i]!;
      if (c === "(") {
        out.push(list());
        continue;
      }
      if (c === ")") {
        flushPos();
        i++;
        return out;
      }
      if (c === ",") flushPos();
      else if (c === " " || c === "\t" || c === "\n" || c === "\r") flushNum();
      else num += c;
      i++;
    }
    throw new FormatError("WKT: a parenthesis not closed");
  };
  let tree: unknown[];
  try {
    tree = list();
  } catch {
    return null;
  }
  const P = (p: unknown): Pos | null => {
    const a = p as number[];
    return Array.isArray(a) && typeof a[0] === "number" && okPos(a[0], a[1]!) ? [a[0], a[1]!] : null;
  };
  const line = (l: unknown): Pos[] | null => {
    const ps = (l as unknown[]).map(P);
    return ps.every((p) => p) ? (ps as Pos[]) : null;
  };
  const poly = (r: unknown): Pos[][] | null => {
    const rs = (r as unknown[]).map(line);
    return rs.length && rs.every((x) => x && x.length >= 4) ? (rs as Pos[][]) : null;
  };
  switch (type) {
    case "POINT": {
      const p = P(tree[0]);
      return p ? { type: "Point", coordinates: p } : null;
    }
    case "LINESTRING": {
      const l = line(tree);
      return l && l.length >= 2 ? { type: "LineString", coordinates: l } : null;
    }
    case "POLYGON": {
      const p = poly(tree);
      return p ? { type: "Polygon", coordinates: p } : null;
    }
    case "MULTIPOINT": {
      // (both MULTIPOINT (1 2, 3 4) and MULTIPOINT ((1 2), (3 4)))
      const ps = tree.map((x) => P(Array.isArray((x as unknown[])[0]) ? (x as unknown[])[0] : x));
      return ps.every((p) => p) ? { type: "MultiPoint", coordinates: ps as Pos[] } : null;
    }
    case "MULTILINESTRING": {
      const ls = tree.map(line);
      return ls.every((l) => l && l.length >= 2) ? { type: "MultiLineString", coordinates: ls as Pos[][] } : null;
    }
    case "MULTIPOLYGON": {
      const ps = tree.map(poly);
      return ps.length && ps.every((p) => p) ? { type: "MultiPolygon", coordinates: ps as Pos[][][] } : null;
    }
  }
  return null;
}

// ---------------------------------------------------------------- CSV

/** A CSV's rows (its separator found among , ; tab |; quotes read). */
export function parseCsv(src: string): { sep: string; rows: string[][] } {
  const body = src.replace(/^﻿/, "");
  const first = body.slice(0, body.search(/\r?\n/) >>> 0 || body.length);
  // (the separator: the one found most often in the first line outside quotes)
  const bare = first.replace(/"[^"]*"/g, "");
  const sep = [",", ";", "\t", "|"].map((c) => [c, bare.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (q) {
      if (c === '"') {
        if (body[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && cell === "") q = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && body[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== "")) rows.push(row);
  return { sep, rows };
}

const LAT = /^(lat|latitude|y|lat_deg|latitude_deg|ylat|wgs84_lat)$/i;
const LON = /^(lon|lng|long|longitude|x|lon_deg|longitude_deg|xlon|wgs84_lon)$/i;
const WKT = /^(wkt|geometry|geom|the_geom|geometrie|wkt_geom)$/i;

/** Whether a text looks like a CSV with places (a lat/lon pair of columns, or a WKT one). */
export function isPlacesCsv(t: string): boolean {
  const { rows } = parseCsv(t.slice(0, 8192));
  const h = rows[0]?.map((x) => x.trim()) ?? [];
  return rows.length >= 2 && (h.some((x) => WKT.test(x)) || (h.some((x) => LAT.test(x)) && h.some((x) => LON.test(x))));
}

/** A CSV as a GeoJSON FeatureCollection: its places by its lat/lon columns or its WKT column; rows without a place counted. */
export function csvToGeoJson(src: string, o: { lat?: string; lon?: string; wkt?: string } = {}): FeatureCollection & { skipped: number } {
  const { rows } = parseCsv(src);
  if (rows.length < 2) throw new FormatError("a CSV without rows");
  const head = rows[0]!.map((x) => x.trim());
  const find = (want: string | undefined, re: RegExp) => (want ? head.indexOf(want) : head.findIndex((x) => re.test(x)));
  const wi = find(o.wkt, WKT);
  const la = find(o.lat, LAT),
    lo = find(o.lon, LON);
  if (wi < 0 && (la < 0 || lo < 0)) throw new FormatError("a CSV without lat/lon columns nor a WKT one");
  const num = (s: string | undefined) => Number((s ?? "").trim().replace(",", "."));
  const features: Feature[] = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    let g: GeoJsonGeometry | null = null;
    if (wi >= 0) g = wktToGeometry(r[wi] ?? "");
    else {
      const lat = num(r[la]),
        lon = num(r[lo]);
      if ((r[la] ?? "").trim() && (r[lo] ?? "").trim() && okPos(lon, lat)) g = { type: "Point", coordinates: [lon, lat] };
    }
    if (!g) {
      skipped++;
      continue;
    }
    const properties: Record<string, string | number> = {};
    head.forEach((k, j) => {
      if (j === wi || ((j === la || j === lo) && wi < 0) || !k) return;
      properties[k] = r[j] ?? "";
    });
    features.push({ type: "Feature", properties, geometry: g });
  }
  if (!features.length) throw new FormatError(`no place read in the CSV (${skipped} rows without one)`);
  return { type: "FeatureCollection", features, skipped };
}

/** What a pasted or dropped text is (null: not known). */
export function sniffText(t: string): "geojson" | "kml" | "gpx" | "csv" | "wkt" | null {
  const s = t.trimStart();
  if (s.startsWith("{")) return "geojson";
  if (isGpx(s)) return "gpx";
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<kml[\s>]/i.test(s.slice(0, 4096))) return "kml";
  if (/^(SRID=\d+;\s*)?(MULTI)?(POINT|LINESTRING|POLYGON)\b/i.test(s)) return "wkt";
  if (isPlacesCsv(s)) return "csv";
  return null;
}

/** Text in a known format as a GeoJSON text (GeoJSON itself unchanged; KML: null — read as KML). */
export function asGeoJsonText(t: string, kind: "geojson" | "gpx" | "csv" | "wkt"): { text: string; skipped?: number; name?: string } {
  if (kind === "geojson") return { text: t };
  if (kind === "gpx") {
    const fc = gpxToGeoJson(t);
    return { text: JSON.stringify(fc), name: fc.name };
  }
  if (kind === "wkt") {
    const gs = t
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map(wktToGeometry);
    const features = gs
      .filter((g): g is GeoJsonGeometry => !!g)
      .map((g, i) => ({ type: "Feature", properties: { n: i + 1 }, geometry: g }));
    if (!features.length) throw new FormatError("no WKT geometry read");
    return { text: JSON.stringify({ type: "FeatureCollection", features }), skipped: gs.length - features.length };
  }
  const fc = csvToGeoJson(t);
  return { text: JSON.stringify({ type: fc.type, features: fc.features }), skipped: fc.skipped };
}
