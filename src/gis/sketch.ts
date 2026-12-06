// E5 of docs/PLAN-GIS-VIEWER-AAA.md §10 — the player's sketches and the export of a vector layer. A sketch is a point, a line or
// an area drawn on the ground (WGS84 longitude, latitude [°], no height: on the ground), with its attributes as text. Written as
// GeoJSON (RFC 7946) and as KML 2.2 with every digit a JavaScript number holds (a round trip to the same doubles: well under a
// centimetre), and read back from the GeoJSON the project keeps. Pure.

import type { Geometry, GisFeature } from "./model";

export type SketchKind = "point" | "line" | "area";

export interface SketchItem {
  kind: SketchKind;
  /** its vertices [lon, lat] (an area's ring open: its first vertex not repeated) */
  pts: [number, number][];
  /** its attributes (its name under `name`) */
  props: Record<string, string>;
}

/** The fewest vertices of each kind. */
export const SKETCH_MIN: Record<SketchKind, number> = { point: 1, line: 2, area: 3 };

/** A sketch's GeoJSON geometry. */
function sketchGeometry(s: SketchItem): Record<string, unknown> {
  if (s.kind === "point") return { type: "Point", coordinates: [...s.pts[0]!] };
  if (s.kind === "line") return { type: "LineString", coordinates: s.pts.map((p) => [...p]) };
  return { type: "Polygon", coordinates: [[...s.pts.map((p) => [...p]), [...s.pts[0]!]]] };
}

/** The sketches as a GeoJSON FeatureCollection (its text). */
export function sketchToGeoJson(items: SketchItem[], name = "Mes croquis"): string {
  return JSON.stringify({
    type: "FeatureCollection",
    name,
    features: items.map((s) => ({ type: "Feature", properties: { ...s.props }, geometry: sketchGeometry(s) })),
  });
}

/** The sketches read back from their GeoJSON (what is not a point, a line or a one-ring area is left out). */
export function geoJsonToSketch(text: string): SketchItem[] {
  let root: { features?: unknown[] };
  try {
    root = JSON.parse(text);
  } catch {
    return [];
  }
  const out: SketchItem[] = [];
  for (const f of Array.isArray(root.features) ? root.features : []) {
    const F = f as { properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } };
    const props: Record<string, string> = {};
    for (const [k, v] of Object.entries(F.properties ?? {})) if (v !== null && v !== undefined) props[k] = String(v);
    const c = F.geometry?.coordinates;
    const pt = (p: unknown): [number, number] | null =>
      Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? [Number(p[0]), Number(p[1])] : null;
    const line = (a: unknown) => (Array.isArray(a) ? a.map(pt).filter((q): q is [number, number] => !!q) : []);
    if (F.geometry?.type === "Point") {
      const p = pt(c);
      if (p) out.push({ kind: "point", pts: [p], props });
    } else if (F.geometry?.type === "LineString") {
      const l = line(c);
      if (l.length >= 2) out.push({ kind: "line", pts: l, props });
    } else if (F.geometry?.type === "Polygon" && Array.isArray(c)) {
      const r = line(c[0]);
      const last = r[r.length - 1];
      if (last && r.length > 1 && last[0] === r[0]![0] && last[1] === r[0]![1]) r.pop();
      if (r.length >= 3) out.push({ kind: "area", pts: r, props });
    }
  }
  return out;
}

/** A sketch's vertex nearest a place within `tolM` metres (a local flat measure: fine over a few kilometres): its item and index. */
export function nearestVertex(
  items: SketchItem[],
  lat: number,
  lon: number,
  tolM: number,
): { item: number; vertex: number; m: number } | null {
  const k = Math.cos((lat * Math.PI) / 180);
  let best: { item: number; vertex: number; m: number } | null = null;
  items.forEach((s, i) =>
    s.pts.forEach(([x, y], j) => {
      const m = Math.hypot((x - lon) * k, y - lat) * 111_195;
      if (m <= tolM && (!best || m < best.m)) best = { item: i, vertex: j, m };
    }),
  );
  return best;
}

// ---------------------------------------------------------------- the export of a vector layer

const gjGeom = (g: Geometry): Record<string, unknown> => {
  switch (g.type) {
    case "Point":
      return { type: "Point", coordinates: [...g.c] };
    case "LineString":
      return { type: "LineString", coordinates: g.c.map((p) => [...p]) };
    case "Polygon":
      return { type: "Polygon", coordinates: g.c.map((r) => r.map((p) => [...p])) };
    default: {
      const kinds = new Set(g.g.map((q) => q.type));
      if (kinds.size === 1 && kinds.has("Point")) return { type: "MultiPoint", coordinates: g.g.map((q) => [...(q as { c: number[] }).c]) };
      if (kinds.size === 1 && kinds.has("LineString"))
        return { type: "MultiLineString", coordinates: g.g.map((q) => (q as { c: number[][] }).c.map((p) => [...p])) };
      if (kinds.size === 1 && kinds.has("Polygon"))
        return { type: "MultiPolygon", coordinates: g.g.map((q) => (q as { c: number[][][] }).c.map((r) => r.map((p) => [...p]))) };
      return { type: "GeometryCollection", geometries: g.g.map(gjGeom) };
    }
  }
};

/** A vector layer's features as GeoJSON (their attributes, their name under `name` when not among them). */
export function featuresToGeoJson(features: GisFeature[], name: string): string {
  return JSON.stringify({
    type: "FeatureCollection",
    name,
    features: features
      .filter((f) => f.geom)
      .map((f) => ({
        type: "Feature",
        properties: { ...(f.name && !("name" in f.props) ? { name: f.name } : {}), ...f.props },
        geometry: gjGeom(f.geom!),
      })),
  });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const coords = (ps: number[][]) => ps.map((p) => p.slice(0, 3).map(String).join(",")).join(" ");

const kmlGeom = (g: Geometry): string => {
  switch (g.type) {
    case "Point":
      return `<Point><coordinates>${coords([g.c])}</coordinates></Point>`;
    case "LineString":
      return `<LineString><tessellate>1</tessellate><coordinates>${coords(g.c)}</coordinates></LineString>`;
    case "Polygon": {
      const [outer, ...holes] = g.c;
      return `<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>${coords(outer ?? [])}</coordinates></LinearRing></outerBoundaryIs>${holes
        .map((r) => `<innerBoundaryIs><LinearRing><coordinates>${coords(r)}</coordinates></LinearRing></innerBoundaryIs>`)
        .join("")}</Polygon>`;
    }
    default:
      return `<MultiGeometry>${g.g.map(kmlGeom).join("")}</MultiGeometry>`;
  }
};

/** A vector layer's features as a KML 2.2 document (on the ground; attributes as ExtendedData; an area's ring closed). */
export function featuresToKml(features: GisFeature[], name: string): string {
  const closed = (g: Geometry): Geometry =>
    g.type === "Polygon"
      ? {
          type: "Polygon",
          c: g.c.map((r) => {
            const a = r[0],
              b = r[r.length - 1];
            return a && b && (a[0] !== b[0] || a[1] !== b[1]) ? [...r, a] : r;
          }),
        }
      : g.type === "Multi"
        ? { type: "Multi", g: g.g.map(closed) }
        : g;
  const marks = features
    .filter((f) => f.geom)
    .map((f) => {
      const data = Object.entries(f.props)
        .map(([k, v]) => `<Data name="${esc(k)}"><value>${esc(v)}</value></Data>`)
        .join("");
      return `<Placemark>${f.name ? `<name>${esc(f.name)}</name>` : ""}${data ? `<ExtendedData>${data}</ExtendedData>` : ""}${kmlGeom(closed(f.geom!))}</Placemark>`;
    });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>\n${marks.join("\n")}\n</Document></kml>\n`;
}
