// The GIS viewer's KML reader (docs/PLAN-GIS-VIEWER-AAA.md §3, OGC 12-007r2): a document's folders as layers, its
// placemarks as features — points, lines, rings and polygons with holes, multi-geometries —, their shared and inline
// styles (Style, StyleMap's normal), their names, descriptions (kept as text: inert) and ExtendedData. What is read but
// not drawn yet is listed in `notes` (models, overlays, network links, tours, tracks), never silently dropped. Pure.

import { boxOf, boxUnion, type LonLatBox } from "./crs";
import type { AltitudeMode, FeatureStyle, Geometry, GisFeature, GisLayer } from "./model";
import { attr, child, kids, parseXml, text, unescapeXml, type XmlNode } from "./xml";

export interface KmlRead {
  title: string;
  layers: GisLayer[];
  features: GisFeature[];
  notes: string[];
}

/** A KML colour (aabbggrr, hex) as CSS rgba(). */
export function kmlColour(s: string | undefined): string | undefined {
  const h = (s ?? "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{8}$/.test(h)) return undefined;
  const a = Number.parseInt(h.slice(0, 2), 16) / 255,
    b = Number.parseInt(h.slice(2, 4), 16),
    g = Number.parseInt(h.slice(4, 6), 16),
    r = Number.parseInt(h.slice(6, 8), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`;
}

/** A KML coordinates list: "lon,lat[,alt]" tuples separated by whitespace. */
export function kmlCoords(s: string): number[][] {
  const out: number[][] = [];
  for (const t of s.trim().split(/\s+/)) {
    if (!t) continue;
    const v = t
      .split(",")
      .filter((q) => q !== "")
      .map(Number);
    if (v.length < 2 || !Number.isFinite(v[0]) || !Number.isFinite(v[1])) continue;
    out.push(v.length >= 3 && Number.isFinite(v[2]) ? [v[0]!, v[1]!, v[2]!] : [v[0]!, v[1]!]);
  }
  return out;
}

const ALT: Record<string, AltitudeMode> = {
  clampToGround: "clampToGround",
  relativeToGround: "relativeToGround",
  absolute: "absolute",
  // (gx's sea-floor modes: read as the ground's — noted)
  clampToSeaFloor: "clampToGround",
  relativeToSeaFloor: "relativeToGround",
};

function styleOf(x: XmlNode | undefined): FeatureStyle {
  const s: FeatureStyle = {};
  if (!x) return s;
  const ls = child(x, "LineStyle");
  if (ls) {
    s.line = kmlColour(text(child(ls, "color"))) ?? s.line;
    const w = Number(text(child(ls, "width")));
    if (w > 0) s.lineWidth = w;
  }
  const ps = child(x, "PolyStyle");
  if (ps) {
    s.fill = kmlColour(text(child(ps, "color"))) ?? s.fill;
    const f = text(child(ps, "fill"));
    const o = text(child(ps, "outline"));
    if (f) s.filled = f !== "0" && f !== "false";
    if (o) s.outlined = o !== "0" && o !== "false";
  }
  const is = child(x, "IconStyle");
  if (is) {
    s.iconColour = kmlColour(text(child(is, "color")));
    const sc = Number(text(child(is, "scale")));
    if (sc > 0) s.iconScale = sc;
    const h = text(child(child(is, "Icon"), "href"));
    if (h) s.icon = h;
  }
  const lb = child(x, "LabelStyle");
  if (lb) s.labelColour = kmlColour(text(child(lb, "color")));
  return s;
}

const merge = (a: FeatureStyle, b: FeatureStyle): FeatureStyle => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
};

const NOT_DRAWN: Record<string, string> = {
  Model: "3D models (COLLADA): lot G4-3D",
  GroundOverlay: "ground overlays: lot G4",
  PhotoOverlay: "photo overlays",
  ScreenOverlay: "screen overlays",
  NetworkLink: "network links: lot G4",
  Tour: "tours",
  Track: "tracks (gx:Track)",
  MultiTrack: "tracks (gx:MultiTrack)",
};

/** A KML document read into layers and features, for a source `sourceId`. Throws on a document that is not KML. */
export function parseKml(src: string, sourceId: string, o: { maxFeatures?: number } = {}): KmlRead {
  const maxFeatures = o.maxFeatures ?? 200_000;
  const root = parseXml(src);
  if (root.local !== "kml") throw new Error(`not a KML document (<${root.name}>)`);
  const notes = new Map<string, number>();
  const note = (k: string) => notes.set(k, (notes.get(k) ?? 0) + 1);
  // the shared styles: Style by id, StyleMap's "normal" pair resolved after
  const styles = new Map<string, FeatureStyle>();
  const maps = new Map<string, string>();
  const collect = (x: XmlNode) => {
    for (const c of x.children) {
      if (c.local === "Style" && attr(c, "id")) styles.set(`#${attr(c, "id")}`, styleOf(c));
      else if (c.local === "StyleMap" && attr(c, "id")) {
        const normal = kids(c, "Pair").find((p) => text(child(p, "key")) === "normal");
        const url = text(child(normal, "styleUrl"));
        if (url) maps.set(`#${attr(c, "id")}`, url.slice(url.indexOf("#")));
        else {
          const inline = child(normal, "Style");
          if (inline) styles.set(`#${attr(c, "id")}`, styleOf(inline));
        }
      }
      if (c.local === "Document" || c.local === "Folder") collect(c);
    }
  };
  collect(root);
  const styleUrl = (u: string): FeatureStyle => {
    const k = u.slice(u.indexOf("#"));
    return styles.get(maps.get(k) ?? k) ?? styles.get(k) ?? {};
  };

  const layers: GisLayer[] = [];
  const features: GisFeature[] = [];
  const doc = child(root, "Document") ?? child(root, "Folder") ?? root;
  const title = text(child(doc, "name")) || "KML";

  const geometry = (x: XmlNode, f: { alt: AltitudeMode; extrude?: boolean; tessellate?: boolean }): Geometry | null => {
    const mode = text(child(x, "altitudeMode")) || text(child(x, "gx:altitudeMode"));
    if (mode && ALT[mode]) f.alt = ALT[mode]!;
    if (/SeaFloor/.test(mode)) note("sea-floor altitude modes (read as the ground's)");
    if (text(child(x, "extrude")) === "1") f.extrude = true;
    if (text(child(x, "tessellate")) === "1") f.tessellate = true;
    switch (x.local) {
      case "Point": {
        const c = kmlCoords(text(child(x, "coordinates")))[0];
        return c ? { type: "Point", c } : null;
      }
      case "LineString":
      case "LinearRing": {
        const c = kmlCoords(text(child(x, "coordinates")));
        return c.length >= 2 ? { type: "LineString", c } : null;
      }
      case "Polygon": {
        const outer = kmlCoords(text(child(child(child(x, "outerBoundaryIs"), "LinearRing"), "coordinates")));
        if (outer.length < 3) return null;
        const holes = kids(x, "innerBoundaryIs")
          .flatMap((ib) => kids(ib, "LinearRing"))
          .map((r) => kmlCoords(text(child(r, "coordinates"))))
          .filter((r) => r.length >= 3);
        return { type: "Polygon", c: [outer, ...holes] };
      }
      case "MultiGeometry": {
        const g = x.children.map((c) => geometry(c, f)).filter((q): q is Geometry => !!q);
        return g.length ? { type: "Multi", g } : null;
      }
      default:
        if (NOT_DRAWN[x.local]) note(NOT_DRAWN[x.local]!);
        return null;
    }
  };

  const GEOMS = new Set(["Point", "LineString", "LinearRing", "Polygon", "MultiGeometry", "Model", "Track", "MultiTrack"]);

  const walk = (x: XmlNode, layer: GisLayer, inherited: FeatureStyle) => {
    let count = 0;
    for (const c of x.children) {
      if (c.local === "Folder" || c.local === "Document") {
        const id = `${layer.id}/${layer.children.length}`;
        const sub: GisLayer = {
          id,
          sourceId,
          name: text(child(c, "name")) || "Folder",
          title: text(child(c, "name")) || "Folder",
          abstract: text(child(c, "description")) || undefined,
          children: [],
          parent: layer.id,
          visible: text(child(c, "visibility")) !== "0",
          opacity: 1,
          box: null,
          queryable: true,
          features: 0,
        };
        layer.children.push(id);
        layers.push(sub);
        count += walk(c, sub, inherited);
        layer.box = boxUnion(layer.box, sub.box);
      } else if (c.local === "Placemark") {
        if (features.length >= maxFeatures) {
          note(`features beyond ${maxFeatures} (not read)`);
          continue;
        }
        const f: GisFeature = {
          id: `${layer.id}#${features.length}`,
          layerId: layer.id,
          srcId: attr(c, "id"),
          name: text(child(c, "name")),
          // (HTML in a description: its tags dropped, its entities read — shown as text, never as markup)
          description:
            unescapeXml(
              text(child(c, "description"))
                .replace(/<[^>]*>/g, " ")
                .replace(/\s+/g, " ")
                .trim(),
            ) || undefined,
          props: {},
          geom: null,
          alt: "clampToGround",
          style: {},
          box: null,
        };
        // its style: shared (styleUrl), then its own inline Style over it
        const su = text(child(c, "styleUrl"));
        f.style = merge(merge(inherited, su ? styleUrl(su) : {}), styleOf(child(c, "Style")));
        const ed = child(c, "ExtendedData");
        if (ed) {
          for (const d of kids(ed, "Data")) {
            const k = attr(d, "name");
            if (k) f.props[k] = text(child(d, "value"));
          }
          for (const sd of kids(ed, "SchemaData"))
            for (const s of kids(sd, "SimpleData")) if (attr(s, "name")) f.props[attr(s, "name")!] = text(s);
        }
        const g = c.children.find((q) => GEOMS.has(q.local));
        if (g) f.geom = geometry(g, f);
        f.box = f.geom ? boxOf(points(f.geom)) : null;
        features.push(f);
        layer.box = boxUnion(layer.box, f.box);
        count++;
      } else if (NOT_DRAWN[c.local]) note(NOT_DRAWN[c.local]!);
      else if (c.local === "Schema" || c.local === "Style" || c.local === "StyleMap") continue;
    }
    layer.features = count;
    return count;
  };

  const top: GisLayer = {
    id: `${sourceId}/k`,
    sourceId,
    name: title,
    title,
    abstract: text(child(doc, "description")) || undefined,
    children: [],
    parent: null,
    visible: true,
    opacity: 1,
    box: null,
    queryable: true,
    features: 0,
  };
  layers.unshift(top);
  walk(doc, top, {});
  return { title, layers, features, notes: [...notes].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)) };
}

/** A geometry's points [lon, lat] (its every vertex). */
export function* points(g: Geometry): Generator<[number, number]> {
  switch (g.type) {
    case "Point":
      yield [g.c[0]!, g.c[1]!];
      break;
    case "LineString":
      for (const p of g.c) yield [p[0]!, p[1]!];
      break;
    case "Polygon":
      for (const r of g.c) for (const p of r) yield [p[0]!, p[1]!];
      break;
    case "Multi":
      for (const q of g.g) yield* points(q);
      break;
  }
}

/** The highest coordinate height in a geometry [m], or null (none given). */
export function maxHeight(g: Geometry): number | null {
  let m: number | null = null;
  const see = (p: number[]) => {
    if (p.length >= 3 && Number.isFinite(p[2])) m = m === null ? p[2]! : Math.max(m, p[2]!);
  };
  const walk = (q: Geometry) => {
    if (q.type === "Point") see(q.c);
    else if (q.type === "LineString") q.c.forEach(see);
    else if (q.type === "Polygon") for (const r of q.c) r.forEach(see);
    else q.g.forEach(walk);
  };
  walk(g);
  return m;
}

/** The box of some features. */
export const featuresBox = (fs: readonly GisFeature[]): LonLatBox | null => fs.reduce<LonLatBox | null>((b, f) => boxUnion(b, f.box), null);
