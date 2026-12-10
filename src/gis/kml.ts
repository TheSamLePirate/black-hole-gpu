// The GIS viewer's KML reader (docs/PLAN-GIS-VIEWER-AAA.md §3 and G4, OGC 12-007r2): a document's folders as layers, its
// placemarks as features — points, lines, rings and polygons with holes, multi-geometries —, their shared and inline
// styles (Style, StyleMap's normal), their names, descriptions (kept as text: inert) and ExtendedData; its ground overlays
// (a box, rotated, or a gx:LatLonQuad), its Regions (box and Lod: what they hold drawn and fetched only while big enough on
// screen — the superoverlays) and its network links (a folder filled by the service when wanted: gis/service.ts). Every
// href resolved by the caller (`resolve`: against the document's URL, or inside its KMZ). What is read but not drawn is
// listed in `notes` (models, photo and screen overlays, tours, tracks, refreshes by view or by time), never silently
// dropped. Pure.

import { boxOf, boxUnion, type LonLatBox } from "./crs";
import type { AltitudeMode, FeatureStyle, Geometry, GisFeature, GisLayer, GisPhoto, GroundOverlay, Region } from "./model";
import { attr, child, kids, parseXml, text, unescapeXml, type XmlNode } from "./xml";

/** A NetworkLink: its folder (filled when its document is read), what it points to, the Regions it lies in. */
export interface KmlLink {
  /** its folder's layer id */
  layerId: string;
  /** resolved (see parseKml's `resolve`) */
  href: string;
  name: string;
  regions: Region[];
}

export interface KmlRead {
  title: string;
  layers: GisLayer[];
  features: GisFeature[];
  links: KmlLink[];
  notes: string[];
}

export interface KmlOptions {
  maxFeatures?: number;
  /** the top layer's id (default `<source>/k`; a network link's document: under its folder) */
  rootId?: string;
  /** its parent (a network link's folder) */
  parent?: string | null;
  /** an href (icon, overlay, link) → what the service fetches: an absolute URL or `kmz:<archive>:<path>`; "" when it leaves */
  resolve?: (href: string) => string;
  /** the Regions the document lies in (a network link's) */
  regions?: Region[];
}

/** A KML Region (`<Region>` child of a feature), or null. */
export function regionOf(x: XmlNode): Region | null {
  const r = child(x, "Region");
  const b = child(r, "LatLonAltBox");
  if (!b) return null;
  const num = (p: XmlNode | undefined, k: string, d: number) => {
    const s = text(child(p, k));
    const v = Number(s);
    return s !== "" && Number.isFinite(v) ? v : d;
  };
  const n = num(b, "north", Number.NaN),
    s = num(b, "south", Number.NaN),
    e = num(b, "east", Number.NaN),
    w = num(b, "west", Number.NaN);
  if (![n, s, e, w].every(Number.isFinite) || n < s) return null;
  const lod = child(r, "Lod");
  return { n, s, e, w, minPx: num(lod, "minLodPixels", 0), maxPx: num(lod, "maxLodPixels", -1) };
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

function styleOf(x: XmlNode | undefined, resolve: (h: string) => string = (h) => h): FeatureStyle {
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
    if (h) s.icon = resolve(h) || undefined;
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
  ScreenOverlay: "screen overlays",
  Tour: "tours",
};

/** A KML document read into layers and features, for a source `sourceId`. Throws on a document that is not KML. */
export function parseKml(src: string, sourceId: string, o: KmlOptions = {}): KmlRead {
  const maxFeatures = o.maxFeatures ?? 200_000;
  const resolve = o.resolve ?? ((h: string) => h);
  const root = parseXml(src);
  if (root.local !== "kml") throw new Error(`not a KML document (<${root.name}>)`);
  const notes = new Map<string, number>();
  const note = (k: string) => notes.set(k, (notes.get(k) ?? 0) + 1);
  // the shared styles: Style by id, StyleMap's "normal" pair resolved after
  const styles = new Map<string, FeatureStyle>();
  const maps = new Map<string, string>();
  const collect = (x: XmlNode) => {
    for (const c of x.children) {
      if (c.local === "Style" && attr(c, "id")) styles.set(`#${attr(c, "id")}`, styleOf(c, resolve));
      else if (c.local === "StyleMap" && attr(c, "id")) {
        const normal = kids(c, "Pair").find((p) => text(child(p, "key")) === "normal");
        const url = text(child(normal, "styleUrl"));
        if (url) maps.set(`#${attr(c, "id")}`, url.slice(url.indexOf("#")));
        else {
          const inline = child(normal, "Style");
          if (inline) styles.set(`#${attr(c, "id")}`, styleOf(inline, resolve));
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
  const links: KmlLink[] = [];
  const doc = child(root, "Document") ?? child(root, "Folder") ?? root;
  const title = text(child(doc, "name")) || "KML";

  // (the gx:Tracks met so far, in the document's order — each one's number in `GisFeature.track`)
  let trackCount = 0;
  const geometry = (
    x: XmlNode,
    f: { alt: AltitudeMode; extrude?: boolean; tessellate?: boolean; model?: GisFeature["model"]; track?: number[] },
  ): Geometry | null => {
    // (gx:altitudeMode's local name is the same)
    const mode = text(child(x, "altitudeMode"));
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
      case "Model": {
        // (a 3D object: its file, its Location as the feature's point, its Orientation and Scale — G4-3D, gis/models3d.ts)
        const loc = child(x, "Location");
        const n = (p: XmlNode | undefined, k: string, d: number) => {
          const s = text(child(p, k));
          return s !== "" && Number.isFinite(Number(s)) ? Number(s) : d;
        };
        const lon = n(loc, "longitude", Number.NaN),
          lat = n(loc, "latitude", Number.NaN);
        const href = text(child(child(x, "Link"), "href"));
        if (!Number.isFinite(lon) || !Number.isFinite(lat) || !href) {
          note("3D models without a place or a file");
          return null;
        }
        const r = resolve(href);
        if (!r) {
          note("3D models whose file is not reachable");
          return null;
        }
        const or = child(x, "Orientation"),
          sc = child(x, "Scale");
        f.model = {
          href: r,
          pose: {
            heading: n(or, "heading", 0),
            tilt: n(or, "tilt", 0),
            roll: n(or, "roll", 0),
            scale: [n(sc, "x", 1), n(sc, "y", 1), n(sc, "z", 1)],
          },
        };
        return { type: "Point", c: [lon, lat, n(loc, "altitude", 0)] };
      }
      case "MultiGeometry": {
        const g = x.children.map((c) => geometry(c, f)).filter((q): q is Geometry => !!q);
        return g.length ? { type: "Multi", g } : null;
      }
      case "Track": {
        // (a timed track — gx:Track, PLAN-DRONE-AAA D1 —: its places as a line at its altitude; its times and angles read by
        // gis/track-read.ts, the track numbered in the document's order so the service can join them — `trackCount`)
        const k = trackCount++;
        const c = kids(x, "coord")
          .map((q) => text(q).split(/\s+/).map(Number))
          .filter((q) => q.length >= 2 && Number.isFinite(q[0]) && Number.isFinite(q[1]))
          .map((q) => (Number.isFinite(q[2]) ? [q[0]!, q[1]!, q[2]!] : [q[0]!, q[1]!]));
        (f.track ??= []).push(k);
        return c.length >= 2 ? { type: "LineString", c } : null;
      }
      case "MultiTrack": {
        const g = kids(x, "Track")
          .map((c) => geometry(c, f))
          .filter((q): q is Geometry => !!q);
        return g.length ? { type: "Multi", g } : null;
      }
      default:
        if (NOT_DRAWN[x.local]) note(NOT_DRAWN[x.local]!);
        return null;
    }
  };

  const GEOMS = new Set(["Point", "LineString", "LinearRing", "Polygon", "MultiGeometry", "Model", "Track", "MultiTrack"]);

  // (a feature's Regions: its folders' and its own)
  const within = (c: XmlNode, regions: Region[]) => {
    const r = regionOf(c);
    return r ? [...regions, r] : regions;
  };
  const folder = (c: XmlNode, layer: GisLayer, regions: Region[]): GisLayer => {
    const id = `${layer.id}/${layer.children.length}`;
    const sub: GisLayer = {
      id,
      sourceId,
      name: text(child(c, "name")) || c.local,
      title: text(child(c, "name")) || c.local,
      abstract: text(child(c, "description")) || undefined,
      children: [],
      parent: layer.id,
      visible: text(child(c, "visibility")) !== "0",
      opacity: 1,
      box: null,
      queryable: true,
      features: 0,
      regions: regions.length ? regions : undefined,
      transient: layer.transient,
    };
    layer.children.push(id);
    layers.push(sub);
    return sub;
  };
  const description = (c: XmlNode) =>
    // (HTML in a description: its tags dropped, its entities read — shown as text, never as markup)
    unescapeXml(
      text(child(c, "description"))
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    ) || undefined;

  const walk = (x: XmlNode, layer: GisLayer, inherited: FeatureStyle, regions: Region[]) => {
    let count = 0;
    for (const c of x.children) {
      if (c.local === "NetworkLink") {
        const link = child(c, "Link") ?? child(c, "Url");
        const href = text(child(link, "href"));
        const rg = within(c, regions);
        const sub = folder(c, layer, rg);
        sub.features = undefined;
        const mode = text(child(link, "viewRefreshMode")),
          rmode = text(child(link, "refreshMode"));
        if (mode && mode !== "never" && mode !== "onRegion") note(`network links refreshed by the view (${mode}): read once`);
        if (rmode === "onInterval" || rmode === "onExpire") note(`network links refreshed by time (${rmode}): read once`);
        const r = href ? resolve(href) : "";
        if (r) links.push({ layerId: sub.id, href: r, name: sub.title, regions: rg });
        else note("network links without a reachable target");
      } else if (c.local === "GroundOverlay") {
        if (features.length >= maxFeatures) continue;
        const ov = overlayOf(c, resolve);
        if (!ov) {
          note("ground overlays without an image or a box");
          continue;
        }
        const ring = overlayRing(ov);
        const f: GisFeature = {
          id: `${layer.id}#${features.length}`,
          layerId: layer.id,
          srcId: attr(c, "id"),
          name: text(child(c, "name")),
          description: description(c),
          props: {},
          geom: { type: "Polygon", c: [ring] },
          alt: "clampToGround",
          // (its outline drawn only when selected: the image is what is shown)
          style: { filled: false, outlined: false },
          box: boxOf(ring.map((p) => [p[0]!, p[1]!] as [number, number])),
          overlay: ov,
        };
        const rg = within(c, regions);
        if (rg.length) f.regions = rg;
        if (text(child(c, "altitude")) && text(child(c, "altitudeMode")) === "absolute")
          note("ground overlays at an altitude: laid on the ground");
        features.push(f);
        layer.box = boxUnion(layer.box, f.box);
        count++;
      } else if (c.local === "PhotoOverlay") {
        // (PLAN-DRONE-AAA D3: its camera's place as a point, the photo with it — its frame and « voir depuis » the game's)
        if (features.length >= maxFeatures) continue;
        const ph = photoOf(c, resolve);
        if (!ph) {
          note("photo overlays without a picture or a camera");
          continue;
        }
        const f: GisFeature = {
          id: `${layer.id}#${features.length}`,
          layerId: layer.id,
          srcId: attr(c, "id"),
          name: text(child(c, "name")),
          description: description(c),
          props: {},
          geom: { type: "Point", c: [ph.lon, ph.lat, ph.alt] },
          alt: ph.altMode,
          style: {},
          box: boxOf([[ph.lon, ph.lat]]),
          photo: ph,
        };
        if (child(c, "ImagePyramid")) note("photo overlays' image pyramids: their base picture only");
        if (text(child(c, "shape")) && text(child(c, "shape")) !== "rectangle") note("photo overlays not rectangular: drawn flat");
        features.push(f);
        layer.box = boxUnion(layer.box, f.box);
        count++;
      } else if (c.local === "Folder" || c.local === "Document") {
        const rg = within(c, regions);
        const sub = folder(c, layer, rg);
        count += walk(c, sub, inherited, rg);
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
          description: description(c),
          props: {},
          geom: null,
          alt: "clampToGround",
          style: {},
          box: null,
        };
        const rg = within(c, regions);
        if (rg.length) f.regions = rg;
        // its style: shared (styleUrl), then its own inline Style over it
        const su = text(child(c, "styleUrl"));
        f.style = merge(merge(inherited, su ? styleUrl(su) : {}), styleOf(child(c, "Style"), resolve));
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
        if (f.geom && f.alt !== "clampToGround" && f.geom.type !== "Point" && !f.track)
          note("lines and areas over the ground: drawn on it");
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
    id: o.rootId ?? `${sourceId}/k`,
    sourceId,
    name: title,
    title,
    abstract: text(child(doc, "description")) || undefined,
    children: [],
    parent: o.parent ?? null,
    visible: true,
    opacity: 1,
    box: null,
    queryable: true,
    features: 0,
    transient: o.rootId ? true : undefined,
  };
  const rg0 = within(doc, o.regions ?? []);
  if (rg0.length) top.regions = rg0;
  layers.unshift(top);
  walk(doc, top, {}, rg0);
  return { title, layers, features, links, notes: [...notes].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)) };
}

/**
 * (PLAN-DRONE-AAA D3) A PhotoOverlay read: its picture, its Camera (or, wanting one, its Point looking straight ahead level), its
 * ViewVolume (wanting one: 60° across, 4:3), its time; null without a picture or a place.
 */
export function photoOf(c: XmlNode, resolve: (h: string) => string = (h) => h): GisPhoto | null {
  const href = text(child(child(c, "Icon"), "href"));
  const src = href ? resolve(href) : "";
  if (!src) return null;
  const num = (p: XmlNode | undefined, k: string, d: number) => {
    const s = text(child(p, k));
    const v = s === "" ? Number.NaN : Number(s);
    return Number.isFinite(v) ? v : d;
  };
  const cam = child(c, "Camera");
  const pt = kmlCoords(text(child(child(c, "Point"), "coordinates")))[0];
  const lat = cam ? num(cam, "latitude", Number.NaN) : (pt?.[1] ?? Number.NaN);
  const lon = cam ? num(cam, "longitude", Number.NaN) : (pt?.[0] ?? Number.NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const mode = text(child(cam ?? child(c, "Point"), "altitudeMode"));
  const altMode: AltitudeMode = mode === "absolute" ? "absolute" : mode === "relativeToGround" ? "relativeToGround" : "clampToGround";
  const vv = child(c, "ViewVolume");
  const half = (k: string, d: number) => Math.max(-89, Math.min(89, num(vv, k, d)));
  return {
    href: src,
    lat,
    lon,
    alt: cam ? num(cam, "altitude", 0) : (pt?.[2] ?? 0),
    altMode,
    heading: cam ? num(cam, "heading", 0) : 0,
    tilt: cam ? num(cam, "tilt", 90) : 90,
    roll: cam ? num(cam, "roll", 0) : 0,
    left: half("leftFov", -30),
    right: half("rightFov", 30),
    bottom: half("bottomFov", -22.5),
    top: half("topFov", 22.5),
    near: Math.max(1, num(vv, "near", 20)),
    when: text(child(child(c, "TimeStamp"), "when")) || undefined,
  };
}

/** A GroundOverlay read: its image, its box or quad, its rotation, alpha and order; null without an image or a place. */
export function overlayOf(c: XmlNode, resolve: (h: string) => string = (h) => h): GroundOverlay | null {
  const href = text(child(child(c, "Icon"), "href"));
  const src = href ? resolve(href) : "";
  if (!src) return null;
  const num = (p: XmlNode | undefined, k: string) => {
    const s = text(child(p, k));
    return s === "" ? Number.NaN : Number(s);
  };
  const colour = kmlColour(text(child(c, "color")));
  const alpha = colour ? Number(colour.slice(colour.lastIndexOf(",") + 1, -1)) : 1;
  const drawOrder = Number(text(child(c, "drawOrder"))) || 0;
  const quad = child(c, "LatLonQuad");
  if (quad) {
    const q = kmlCoords(text(child(quad, "coordinates")));
    if (q.length !== 4) return null;
    const lats = q.map((p) => p[1]!),
      lons = q.map((p) => p[0]!);
    return {
      href: src,
      n: Math.max(...lats),
      s: Math.min(...lats),
      e: Math.max(...lons),
      w: Math.min(...lons),
      rot: 0,
      quad: q.map((p) => [p[0]!, p[1]!]),
      alpha,
      drawOrder,
    };
  }
  const b = child(c, "LatLonBox");
  const n = num(b, "north"),
    s = num(b, "south"),
    e = num(b, "east"),
    w = num(b, "west");
  if (![n, s, e, w].every(Number.isFinite) || n <= s) return null;
  const rot = num(b, "rotation");
  return { href: src, n, s, e, w, rot: Number.isFinite(rot) ? rot : 0, alpha, drawOrder };
}

/**
 * A ground overlay's image point (u east, v down, each 0…1) on the ground [lon, lat]: the box rotated about its centre in a
 * local flat frame (east, north), or the quad's bilinear map.
 */
export function overlayAt(o: GroundOverlay, u: number, v: number): [number, number] {
  if (o.quad) {
    const [ll, lr, ur, ul] = o.quad as [number[], number[], number[], number[]];
    const top = [ul[0]! + (ur[0]! - ul[0]!) * u, ul[1]! + (ur[1]! - ul[1]!) * u];
    const bot = [ll[0]! + (lr[0]! - ll[0]!) * u, ll[1]! + (lr[1]! - ll[1]!) * u];
    return [top[0]! + (bot[0]! - top[0]!) * v, top[1]! + (bot[1]! - top[1]!) * v];
  }
  // (a box across ±180°: east past 180)
  const e = o.e < o.w ? o.e + 360 : o.e;
  const lon = o.w + (e - o.w) * u,
    lat = o.n - (o.n - o.s) * v;
  if (!o.rot) return [lon, lat];
  const lc = (o.w + e) / 2,
    pc = (o.n + o.s) / 2;
  const k = Math.cos((pc * Math.PI) / 180);
  const dx = (lon - lc) * k,
    dy = lat - pc;
  const a = (o.rot * Math.PI) / 180;
  return [lc + (dx * Math.cos(a) - dy * Math.sin(a)) / k, pc + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** A ground overlay's outline [lon, lat] (closed ring). */
export function overlayRing(o: GroundOverlay): number[][] {
  const out = [overlayAt(o, 0, 1), overlayAt(o, 1, 1), overlayAt(o, 1, 0), overlayAt(o, 0, 0)];
  return [...out, out[0]!];
}

/** Whether a Region is active for a box seen at `px` pixels across (√ of its area on screen). */
export const regionActive = (r: Region, px: number) => px >= r.minPx && (r.maxPx < 0 || px <= r.maxPx);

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
