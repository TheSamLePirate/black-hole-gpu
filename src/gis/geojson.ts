// The GIS viewer's GeoJSON reader (docs/PLAN-GIS-VIEWER-AAA.md G4, RFC 7946): a FeatureCollection, a Feature or a bare
// geometry as one vector layer — points, lines, polygons with holes, their Multi forms and geometry collections —, each
// feature's properties as its attributes (their values as text), its name from the usual keys, its look from the
// simplestyle keys (stroke, fill, marker-color…). Positions are WGS84 longitude, latitude and, when given, a height over the
// ellipsoid (RFC 7946 §4: the `ellipsoid` altitude mode). A legacy `crs` member naming another system is refused (its
// numbers are not degrees). Pure.

import { boxOf, boxUnion } from "./crs";
import { points } from "./kml";
import type { FeatureStyle, Geometry, GisFeature, GisLayer } from "./model";

export interface GeoJsonRead {
  title: string;
  layers: GisLayer[];
  features: GisFeature[];
  notes: string[];
}

type Json = Record<string, unknown>;

const isObj = (x: unknown): x is Json => !!x && typeof x === "object" && !Array.isArray(x);

/** Whether a text looks like GeoJSON (a JSON object with a GeoJSON `type`). */
export function isGeoJson(text: string): boolean {
  const head = text.slice(0, 4096).trimStart();
  return (
    head.startsWith("{") &&
    /"type"\s*:\s*"(FeatureCollection|Feature|Point|MultiPoint|LineString|MultiLineString|Polygon|MultiPolygon|GeometryCollection)"/.test(
      text.slice(0, 1 << 20),
    )
  );
}

/** A simplestyle colour (#rgb, #rrggbb) with an opacity, as CSS rgba(). */
function colour(c: unknown, a: unknown): string | undefined {
  if (typeof c !== "string") return undefined;
  let h = c.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((q) => q + q).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) return undefined;
  const al = typeof a === "number" && a >= 0 && a <= 1 ? a : 1;
  return `rgba(${Number.parseInt(h.slice(0, 2), 16)}, ${Number.parseInt(h.slice(2, 4), 16)}, ${Number.parseInt(h.slice(4, 6), 16)}, ${al})`;
}

const NAME_KEYS = ["name", "title", "nom", "label", "libelle", "NAME", "Name", "NOM"];

/** A GeoJSON document read into one layer, for a source `sourceId`. Throws on what is not GeoJSON or not WGS84. */
export function parseGeoJson(src: string, sourceId: string, o: { title?: string; maxFeatures?: number } = {}): GeoJsonRead {
  const maxFeatures = o.maxFeatures ?? 200_000;
  let root: unknown;
  try {
    root = JSON.parse(src);
  } catch (e) {
    throw new Error(`not JSON (${(e as Error).message.slice(0, 80)})`);
  }
  if (!isObj(root) || typeof root.type !== "string") throw new Error("not a GeoJSON document");
  const crs = isObj(root.crs) && isObj(root.crs.properties) ? String(root.crs.properties.name ?? "") : "";
  if (crs && !/CRS84|EPSG:?:?4326|EPSG::4979|CRS:84/i.test(crs)) throw new Error(`coordinates in ${crs}: not WGS84 degrees (RFC 7946)`);
  const notes = new Map<string, number>();
  const note = (k: string) => notes.set(k, (notes.get(k) ?? 0) + 1);
  const title = o.title ?? (typeof root.name === "string" ? root.name : "GeoJSON");
  const layer: GisLayer = {
    id: `${sourceId}/g`,
    sourceId,
    name: title,
    title,
    children: [],
    parent: null,
    visible: true,
    opacity: 1,
    box: null,
    queryable: true,
    features: 0,
  };
  const features: GisFeature[] = [];
  let heights = false;

  const pos = (p: unknown): number[] | null => {
    if (!Array.isArray(p) || p.length < 2) return null;
    const [x, y, z] = p as number[];
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(y!) > 90 || Math.abs(x!) > 540) {
      note("positions out of WGS84's range (left out)");
      return null;
    }
    if (Number.isFinite(z)) {
      // (heights all 0 — a 2D export's filler — are no heights: see below)
      if (z !== 0) heights = true;
      return [x!, y!, z!];
    }
    return [x!, y!];
  };
  const line = (a: unknown) => (Array.isArray(a) ? a.map(pos).filter((q): q is number[] => !!q) : []);
  const geometry = (g: unknown, depth = 0): Geometry | null => {
    if (!isObj(g) || depth > 8) return null;
    const c = g.coordinates;
    switch (g.type) {
      case "Point": {
        const p = pos(c);
        return p ? { type: "Point", c: p } : null;
      }
      case "MultiPoint": {
        const ps = line(c).map((p): Geometry => ({ type: "Point", c: p }));
        return ps.length ? { type: "Multi", g: ps } : null;
      }
      case "LineString": {
        const l = line(c);
        return l.length >= 2 ? { type: "LineString", c: l } : null;
      }
      case "MultiLineString": {
        const ls = (Array.isArray(c) ? c : [])
          .map(line)
          .filter((l) => l.length >= 2)
          .map((l): Geometry => ({ type: "LineString", c: l }));
        return ls.length ? { type: "Multi", g: ls } : null;
      }
      case "Polygon": {
        const rings = (Array.isArray(c) ? c : []).map(line).filter((r) => r.length >= 3);
        return rings.length ? { type: "Polygon", c: rings } : null;
      }
      case "MultiPolygon": {
        const ps = (Array.isArray(c) ? c : [])
          .map((poly) => (Array.isArray(poly) ? poly.map(line).filter((r) => r.length >= 3) : []))
          .filter((rings) => rings.length)
          .map((rings): Geometry => ({ type: "Polygon", c: rings }));
        return ps.length ? { type: "Multi", g: ps } : null;
      }
      case "GeometryCollection": {
        const gs = (Array.isArray(g.geometries) ? g.geometries : []).map((q) => geometry(q, depth + 1)).filter((q): q is Geometry => !!q);
        return gs.length ? { type: "Multi", g: gs } : null;
      }
      default:
        note(`geometries of type ${String(g.type)}`);
        return null;
    }
  };
  const add = (f: Json | null, g: unknown) => {
    if (features.length >= maxFeatures) {
      note(`features beyond ${maxFeatures} (not read)`);
      return;
    }
    const props: Record<string, string> = {};
    const P = f && isObj(f.properties) ? f.properties : {};
    for (const [k, v] of Object.entries(P)) {
      if (v === null || v === undefined) continue;
      props[k] = typeof v === "object" ? JSON.stringify(v).slice(0, 2000) : String(v);
    }
    const name = NAME_KEYS.map((k) => P[k]).find((v) => typeof v === "string" || typeof v === "number");
    const style: FeatureStyle = {};
    style.line = colour(P.stroke, P["stroke-opacity"]);
    if (typeof P["stroke-width"] === "number" && P["stroke-width"] > 0) style.lineWidth = P["stroke-width"];
    style.fill = colour(P.fill, P["fill-opacity"] ?? 0.6);
    style.iconColour = colour(P["marker-color"], 1);
    const desc =
      typeof P.description === "string"
        ? P.description
            .replace(/<[^>]*>/g, " ")
            .replace(/\s+/g, " ")
            .trim()
        : "";
    const geom = geometry(g);
    const feat: GisFeature = {
      id: `${layer.id}#${features.length}`,
      layerId: layer.id,
      srcId: f && (typeof f.id === "string" || typeof f.id === "number") ? String(f.id) : undefined,
      name: name === undefined ? "" : String(name),
      description: desc || undefined,
      props,
      geom,
      alt: "clampToGround",
      style,
      box: geom ? boxOf(points(geom)) : null,
    };
    features.push(feat);
    layer.box = boxUnion(layer.box, feat.box);
  };
  const walk = (x: Json, depth: number) => {
    if (x.type === "FeatureCollection") {
      for (const f of Array.isArray(x.features) ? x.features : []) if (isObj(f)) walk(f, depth + 1);
    } else if (x.type === "Feature") add(x, x.geometry);
    else add(null, x);
  };
  walk(root, 0);
  // (heights given: over the ellipsoid — RFC 7946 §4; points placed at them, lines and areas drawn on the ground. Every
  // height 0: a flat export's filler, read as on the ground — not 0 m over the ellipsoid, tens of metres underground)
  if (heights)
    for (const f of features)
      if (f.geom) {
        f.alt = "ellipsoid";
        if (f.geom.type !== "Point") note("lines and areas over the ground: drawn on it");
      }
  layer.features = features.length;
  return { title, layers: [layer], features, notes: [...notes].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)) };
}
