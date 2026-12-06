// The GIS viewer's service discovery (docs/PLAN-GIS-VIEWER-AAA.md §3): a WMS 1.1.1 / 1.3.0 or a WMTS 1.0 GetCapabilities
// read into the layers' tree — names, titles, boxes, styles, formats, legends, dimensions inherited as the WMS says
// (OGC 06-042 §7.2.4.8: CRS, styles, boxes and dimensions inherited from the parent). A service exception sent with
// HTTP 200 is an error here. Pure.

import { boxOf, pickCrs, type LonLatBox, type WmsVersion } from "./crs";
import { attr, child, descendants, kids, parseXml, path, text, type XmlNode } from "./xml";

export interface CapLayer {
  name?: string;
  title: string;
  abstract?: string;
  box: LonLatBox | null;
  crs: string[];
  styles: { name: string; title: string; legend?: string }[];
  queryable: boolean;
  dims: Record<string, { default?: string; values?: string }>;
  attribution?: string;
  children: CapLayer[];
}

export interface WmsCaps {
  kind: "wms";
  version: WmsVersion;
  title: string;
  getMap: string;
  getMapFormats: string[];
  getFeatureInfo?: string;
  infoFormats: string[];
  root: CapLayer;
}

export interface WmtsLayer {
  id: string;
  title: string;
  abstract?: string;
  box: LonLatBox | null;
  formats: string[];
  styles: { id: string; legend?: string; isDefault: boolean }[];
  /** matrix sets usable as Web Mercator or 2:1 equirectangular: their id, grid, and matrices' ids by level */
  sets: { id: string; grid: "merc" | "eq"; matrices: { id: string; z: number }[] }[];
  /** the RESTful template, when given */
  template?: string;
  /** its dimensions' defaults (`Time` → `current`: swisstopo's template holds `{Time}`) */
  dims: Record<string, string>;
}

export interface WmtsCaps {
  kind: "wmts";
  title: string;
  /** KVP GetTile endpoint */
  getTile?: string;
  layers: WmtsLayer[];
}

export class ServiceError extends Error {}

/** An OGC exception report, if the document is one: its message. */
export function serviceException(root: XmlNode): string | null {
  if (!/Exception/.test(root.local)) return null;
  const ex = descendants(root, "ServiceException")[0] ?? descendants(root, "Exception")[0];
  const msg = ex ? text(ex) || text(child(ex, "ExceptionText")) : text(root);
  const code = ex ? (attr(ex, "code") ?? attr(ex, "exceptionCode")) : undefined;
  return `${code ? `${code}: ` : ""}${msg || "service exception"}`.slice(0, 400);
}

const href = (x: XmlNode | undefined) => (x ? (attr(x, "href") ?? "") : "");

/** The endpoint of an operation (its DCPType's HTTP Get), a trailing "?" or "&" kept for appending. */
function opUrl(op: XmlNode | undefined): string | undefined {
  if (!op) return undefined;
  const get = descendants(op, "Get")[0];
  const res = get ? (child(get, "OnlineResource") ?? descendants(get, "OnlineResource")[0]) : undefined;
  const u = res ? href(res) : get ? (attr(get, "href") ?? "") : "";
  return u || undefined;
}

function wmsLayer(
  x: XmlNode,
  version: WmsVersion,
  inherited: { crs: string[]; styles: CapLayer["styles"]; box: LonLatBox | null; dims: CapLayer["dims"]; attribution?: string },
): CapLayer {
  const crsTag = version === "1.3.0" ? "CRS" : "SRS";
  // (1.1.1 may list several in one SRS element, space separated)
  const own = kids(x, crsTag).flatMap((c) => text(c).split(/\s+/).filter(Boolean));
  const crs = [...new Set([...inherited.crs, ...own])];
  const geo =
    version === "1.3.0"
      ? (() => {
          const g = child(x, "EX_GeographicBoundingBox");
          if (!g) return null;
          const v = (k: string) => Number(text(child(g, k)));
          return { w: v("westBoundLongitude"), s: v("southBoundLatitude"), e: v("eastBoundLongitude"), n: v("northBoundLatitude") };
        })()
      : (() => {
          const g = child(x, "LatLonBoundingBox");
          if (!g) return null;
          const v = (k: string) => Number(attr(g, k));
          return { w: v("minx"), s: v("miny"), e: v("maxx"), n: v("maxy") };
        })();
  const box = geo && [geo.w, geo.s, geo.e, geo.n].every(Number.isFinite) ? geo : inherited.box;
  const styles = [...inherited.styles];
  for (const s of kids(x, "Style")) {
    const name = text(child(s, "Name"));
    const legend = href(path(s, "LegendURL", "OnlineResource"));
    const i = styles.findIndex((q) => q.name === name);
    const st = { name, title: text(child(s, "Title")) || name, legend: legend || undefined };
    if (i >= 0) styles[i] = st;
    else styles.push(st);
  }
  const dims: CapLayer["dims"] = { ...inherited.dims };
  for (const d of kids(x, "Dimension")) {
    const nm = (attr(d, "name") ?? "").toUpperCase();
    if (!nm) continue;
    dims[nm] = { default: attr(d, "default"), values: text(d) || undefined };
  }
  // (1.1.1: the extent in a separate Extent element)
  for (const d of kids(x, "Extent")) {
    const nm = (attr(d, "name") ?? "").toUpperCase();
    if (nm) dims[nm] = { default: attr(d, "default"), values: text(d) || undefined };
  }
  const attribution = text(path(x, "Attribution", "Title")) || inherited.attribution;
  const name = text(child(x, "Name")) || undefined;
  const layer: CapLayer = {
    name,
    title: text(child(x, "Title")) || name || "",
    abstract: text(child(x, "Abstract")) || undefined,
    box,
    crs,
    styles,
    queryable: attr(x, "queryable") === "1" || attr(x, "queryable") === "true",
    dims,
    attribution,
    children: [],
  };
  layer.children = kids(x, "Layer").map((c) => wmsLayer(c, version, { crs, styles, box, dims, attribution }));
  return layer;
}

/** A WMS GetCapabilities document read. Throws ServiceError on an exception report or a document that is not one. */
export function parseWmsCaps(xml: string): WmsCaps {
  const root = parseXml(xml);
  const ex = serviceException(root);
  if (ex) throw new ServiceError(ex);
  if (root.local !== "WMS_Capabilities" && root.local !== "WMT_MS_Capabilities")
    throw new ServiceError(`not a WMS capabilities document (<${root.name}>)`);
  const version: WmsVersion = (attr(root, "version") ?? "").startsWith("1.3") ? "1.3.0" : "1.1.1";
  const cap = child(root, "Capability");
  const req = child(cap, "Request");
  const gm = child(req, "GetMap");
  const gfi = child(req, "GetFeatureInfo");
  const top = child(cap, "Layer");
  if (!top) throw new ServiceError("no layer in the capabilities");
  const getMap = opUrl(gm);
  if (!getMap) throw new ServiceError("no GetMap endpoint");
  return {
    kind: "wms",
    version,
    title: text(path(root, "Service", "Title")) || "WMS",
    getMap,
    getMapFormats: kids(gm, "Format").map(text),
    getFeatureInfo: opUrl(gfi),
    infoFormats: kids(gfi, "Format").map(text),
    root: wmsLayer(top, version, { crs: [], styles: [], box: null, dims: {} }),
  };
}

/** The format the viewer asks a WMS image in: a transparent PNG first. */
export function pickFormat(formats: readonly string[]): string {
  const f = formats.map((x) => x.toLowerCase());
  for (const want of ["image/png", "image/png; mode=8bit", "image/png8", "image/webp", "image/jpeg"]) {
    const i = f.indexOf(want);
    if (i >= 0) return formats[i]!;
  }
  return formats.find((x) => x.toLowerCase().startsWith("image/")) ?? "image/png";
}

/** Whether a WMS layer can be asked in a system the viewer draws. */
export const wmsDrawable = (l: CapLayer) => !!l.name && pickCrs(l.crs) !== null;

// ---------------------------------------------------------------------------------------------------- WMTS

/** a matrix set on Web Mercator: by its CRS (EPSG::3857 in any URN form) or its well-known scale set */
const WEB_MERC_SETS = /3857|900913|GoogleMapsCompatible|WebMercatorQuad/i;
/** (LM1) a 2:1 equirectangular geographic matrix set (NASA Moon/Mars Trek default028mm, EPSG:4326/104903/104905, WorldCRS84Quad) */
const EQ_SETS = /4326|CRS84|OGC:2:84|104903|104905|104900|default028mm|WorldCRS84Quad/i;

/** A WMTS GetCapabilities document read: the layers drawable on Web Mercator or 2:1 equirectangular matrix sets. */
export function parseWmtsCaps(xml: string): WmtsCaps {
  const root = parseXml(xml);
  const ex = serviceException(root);
  if (ex) throw new ServiceError(ex);
  if (root.local !== "Capabilities") throw new ServiceError(`not a WMTS capabilities document (<${root.name}>)`);
  const contents = child(root, "Contents");
  // the matrix sets: Web Mercator (from scale: level 0 = 559 082 264 at 0.28 mm) or 2:1 equirectangular (from MatrixHeight = 2^z)
  const sets = new Map<string, { grid: "merc" | "eq"; matrices: { id: string; z: number }[] }>();
  for (const s of kids(contents, "TileMatrixSet")) {
    const id = text(child(s, "Identifier"));
    const crs = text(child(s, "SupportedCRS"));
    const wk = text(child(s, "WellKnownScaleSet"));
    const isMerc = WEB_MERC_SETS.test(`${crs} ${wk}`);
    const isEq = !isMerc && EQ_SETS.test(`${id} ${crs} ${wk}`);
    if (!isMerc && !isEq) continue;
    const ms: { id: string; z: number }[] = [];
    for (const m of kids(s, "TileMatrix")) {
      const mid = text(child(m, "Identifier"));
      if (isMerc) {
        const sd = Number(text(child(m, "ScaleDenominator")));
        if (!(sd > 0)) continue;
        const z = Math.round(Math.log2(559082264.0287178 / sd));
        ms.push({ id: mid, z });
      } else {
        const mw = Math.round(Number(text(child(m, "MatrixWidth"))));
        const mh = Math.round(Number(text(child(m, "MatrixHeight"))));
        if (!(mh >= 1) || Math.abs(mw - 2 * mh) > 1) continue;
        const z = Math.round(Math.log2(mh));
        if (Math.abs(2 ** z - mh) > 0) continue;
        ms.push({ id: mid, z });
      }
    }
    if (ms.length) sets.set(id, { grid: isMerc ? "merc" : "eq", matrices: ms });
  }
  const layers: WmtsLayer[] = [];
  for (const l of kids(contents, "Layer")) {
    const bb = child(l, "WGS84BoundingBox");
    let box: LonLatBox | null = null;
    if (bb) {
      const lc = text(child(bb, "LowerCorner")).split(/\s+/).map(Number);
      const uc = text(child(bb, "UpperCorner")).split(/\s+/).map(Number);
      if (lc.length === 2 && uc.length === 2)
        box = boxOf([
          [lc[0]!, lc[1]!],
          [uc[0]!, uc[1]!],
        ]);
    }
    const linked = kids(l, "TileMatrixSetLink")
      .map((k) => text(child(k, "TileMatrixSet")))
      .filter((id) => sets.has(id))
      .map((id) => ({ id, ...sets.get(id)! }))
      .sort((a, b) => (a.grid === b.grid ? 0 : a.grid === "merc" ? -1 : 1));
    const tpl = kids(l, "ResourceURL").find((r) => (attr(r, "resourceType") ?? "tile") === "tile");
    const rawTpl = tpl ? attr(tpl, "template") : undefined;
    // (NASA Trek capabilities sometimes emit `1.0.0//{Style}/...`; normalise non-scheme double slashes)
    const template = rawTpl ? rawTpl.replace(/([^:])\/\/+/g, "$1/") : undefined;
    // (each dimension's default, else its first value — a template's `{Time}` filled with it; e2e gis-catalogue, 6 Dec)
    const dims: Record<string, string> = {};
    for (const d of kids(l, "Dimension")) {
      const id = text(child(d, "Identifier"));
      const v = text(child(d, "Default")) || text(child(d, "Value"));
      if (id && v) dims[id] = v;
    }
    layers.push({
      id: text(child(l, "Identifier")),
      title: text(child(l, "Title")) || text(child(l, "Identifier")),
      abstract: text(child(l, "Abstract")) || undefined,
      box,
      formats: kids(l, "Format").map(text),
      styles: kids(l, "Style").map((s) => ({
        id: text(child(s, "Identifier")),
        legend: href(child(s, "LegendURL")) || undefined,
        isDefault: attr(s, "isDefault") === "true",
      })),
      sets: linked,
      template,
      dims,
    });
  }
  // the KVP endpoint (OperationsMetadata › GetTile › Get)
  let getTile: string | undefined;
  for (const op of descendants(root, "Operation"))
    if (attr(op, "name") === "GetTile") {
      const g = descendants(op, "Get")[0];
      getTile = g ? attr(g, "href") : undefined;
    }
  return { kind: "wmts", title: text(path(root, "ServiceIdentification", "Title")) || "WMTS", getTile, layers };
}

/** (E4) A WFS's feature types as its capabilities list them. */
export interface WfsCaps {
  kind: "wfs";
  version: string;
  title: string;
  /** GetFeature's endpoint (GET), else the capabilities' own */
  getFeature?: string;
  /** whether it answers GeoJSON (an outputFormat with « json »): the format asked */
  json: string | null;
  types: { name: string; title: string; box: LonLatBox | null }[];
}

/** (E4) A WFS 1.0 / 1.1 / 2.0 GetCapabilities read: its feature types, its GetFeature endpoint, its GeoJSON format if any. */
export function parseWfsCaps(xml: string): WfsCaps {
  const root = parseXml(xml);
  const ex = serviceException(root);
  if (ex) throw new ServiceError(ex);
  if (root.local !== "WFS_Capabilities") throw new ServiceError(`not a WFS capabilities document (<${root.name}>)`);
  const version = attr(root, "version") ?? "1.1.0";
  // (the formats: 2.0/1.1 under OperationsMetadata's Parameter « outputFormat »; 1.0 under GetFeature's ResultFormat)
  const formats: string[] = [];
  let getFeature: string | undefined;
  for (const op of descendants(root, "Operation"))
    if (attr(op, "name") === "GetFeature") {
      const g = descendants(op, "Get")[0];
      getFeature ??= g ? attr(g, "href") : undefined;
      for (const p of kids(op, "Parameter"))
        if (/^outputformat$/i.test(attr(p, "name") ?? "")) formats.push(...descendants(p, "Value").map(text));
    }
  const gf10 = path(root, "Capability", "Request", "GetFeature");
  if (gf10) {
    const g = descendants(gf10, "Get")[0];
    getFeature ??= g ? (attr(g, "onlineResource") ?? attr(g, "href")) : undefined;
    for (const f of child(gf10, "ResultFormat")?.children ?? []) formats.push(f.local);
  }
  const types = descendants(root, "FeatureType").map((ft) => {
    const name = text(child(ft, "Name"));
    let box: LonLatBox | null = null;
    const wgs = child(ft, "WGS84BoundingBox");
    if (wgs) {
      const lo = text(child(wgs, "LowerCorner")).split(/\s+/).map(Number),
        hi = text(child(wgs, "UpperCorner")).split(/\s+/).map(Number);
      if (lo.length === 2 && hi.length === 2 && [...lo, ...hi].every(Number.isFinite)) box = { w: lo[0]!, s: lo[1]!, e: hi[0]!, n: hi[1]! };
    }
    const ll = child(ft, "LatLongBoundingBox");
    if (!box && ll) {
      const [w, s, e, n] = ["minx", "miny", "maxx", "maxy"].map((k) => Number(attr(ll, k)));
      if ([w, s, e, n].every(Number.isFinite)) box = { w: w!, s: s!, e: e!, n: n! };
    }
    for (const f of descendants(ft, "Format")) formats.push(text(f));
    return { name, title: text(child(ft, "Title")) || name, box };
  });
  if (!types.some((t) => t.name)) throw new ServiceError("no feature type in the WFS capabilities");
  const json = formats.find((f) => /^application\/(geo\+)?json$/i.test(f)) ?? formats.find((f) => /json/i.test(f)) ?? null;
  return {
    kind: "wfs",
    version,
    title: text(path(root, "ServiceIdentification", "Title")) || text(path(root, "Service", "Title")) || "WFS",
    getFeature,
    json,
    types: types.filter((t) => t.name),
  };
}

/** (E4) A WFS GetFeature for a type in GeoJSON — in WFS 1.0.0, whose EPSG:4326 is always longitude, latitude (1.1 and 2.0 turn it to latitude first) —, its count capped. */
export function wfsGetFeatureUrl(endpoint: string, typeName: string, o: { format?: string | null; max?: number } = {}): string {
  const u = new URL(endpoint);
  for (const k of [...u.searchParams.keys()])
    if (/^(service|request|version|typename|typenames|outputformat|srsname|maxfeatures|count)$/i.test(k)) u.searchParams.delete(k);
  u.searchParams.set("SERVICE", "WFS");
  u.searchParams.set("VERSION", "1.0.0");
  u.searchParams.set("REQUEST", "GetFeature");
  u.searchParams.set("TYPENAME", typeName);
  u.searchParams.set("OUTPUTFORMAT", o.format ?? "application/json");
  u.searchParams.set("SRSNAME", "EPSG:4326");
  u.searchParams.set("MAXFEATURES", String(o.max ?? 20000));
  return u.toString();
}

/** Which kind of capabilities a document is, from its root (null: neither). */
export function capsKind(xml: string): "wms" | "wmts" | "wfs" | "kml" | null {
  const head = xml.slice(0, 4000);
  if (/<(\w+:)?WFS_Capabilities/.test(head)) return "wfs";
  if (/<(\w+:)?WMS_Capabilities|<WMT_MS_Capabilities/.test(head)) return "wms";
  if (/<(\w+:)?Capabilities[\s>]/.test(head) && /wmts/i.test(head)) return "wmts";
  if (/<(\w+:)?kml[\s>]/.test(head)) return "kml";
  return null;
}
