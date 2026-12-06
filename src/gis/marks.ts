// The GIS viewer's points in the 3D view (PLAN-GIS-VIEWER-AAA G1): a KML point is a mark over the scene — a light at its
// place and its name — drawn by the overlay the real traffic uses (ui/overlay.ts), hidden behind a hill or a building by
// the same occlusion test (renderer.labelSeen: the scene's depth read back at the mark). Lines and areas draped on the
// ground come with G2. Its place: WGS84 — on the ground the game knows (clampToGround), over it (relativeToGround), or
// absolute over the sea (KML's EGM96 heights taken as EGM2008's, said in the card) — never before the geoid's map is in.

import type { TrafficMark } from "../controller/traffic";
import { geodeticToCart } from "../system/ellipsoid";
import { bodyFigure, type GisBody } from "./body";
import type { GisFeature } from "./model";
import type { GisService } from "./service";
import { withAlpha } from "./style";

type Vec3 = [number, number, number];

export interface MarkView {
  /** our place in the body's coordinates [m] (body-fixed) */
  p0: Vec3;
  /** a body-fixed vector → the camera's axes (right, up, forward) [m] */
  toCam(v: Vec3): Vec3;
  /** the view's place [°] */
  lat: number;
  lon: number;
  /** (LM0) which body's figure to place marks on (default: `"earth"`) */
  body?: GisBody;
}

export interface MarkGround {
  /** the ground's height over the ellipsoid [m] (0: not known) */
  ground(lat: number, lon: number): number;
  /** the geoid's height N over the ellipsoid [m]; null while its map is not in */
  geoid(lat: number, lon: number): number | null;
}

const D = Math.PI / 180;

/** A point feature's height over the ellipsoid [m], or null when it cannot be placed yet. */
export function pointHeight(f: GisFeature, lat: number, lon: number, z: number | undefined, G: MarkGround): number | null {
  if (f.alt === "clampToGround") return G.ground(lat, lon) + 1.5;
  if (f.alt === "relativeToGround") return G.ground(lat, lon) + (z ?? 0);
  // (GeoJSON's heights: over the ellipsoid already)
  if (f.alt === "ellipsoid") return z ?? G.ground(lat, lon);
  const N = G.geoid(lat, lon);
  return N === null ? null : (z ?? 0) + N;
}

/** The marks of the shown points within `reach` [m] of the view, the nearest `max`. */
export function gisMarks(g: GisService, V: MarkView, G: MarkGround, o: { reach?: number; max?: number } = {}): TrafficMark[] {
  const reach = o.reach ?? 60_000;
  const max = o.max ?? 64;
  const fig = bodyFigure(V.body);
  const mPerDeg = fig.a * D;
  const dLat = reach / mPerDeg,
    dLon = reach / (mPerDeg * Math.max(0.05, Math.cos(V.lat * D)));
  const near: { f: GisFeature; lat: number; lon: number; z?: number }[] = [];
  for (const f of g.shownFeatures()) {
    if (f.geom?.type !== "Point") continue;
    const lon = f.geom.c[0]!,
      lat = f.geom.c[1]!;
    if (Math.abs(lat - V.lat) > dLat) continue;
    const dl = Math.abs(((lon - V.lon + 540) % 360) - 180);
    if (dl > dLon) continue;
    near.push({ f, lat, lon, z: f.geom.c[2] });
    if (near.length > 4000) break;
  }
  const out: (TrafficMark & { d2: number })[] = [];
  // (E1) a point's light at its document's opacity and the whole GIS's; none at 0
  const alphaOf = new Map<string, number>();
  for (const n of near) {
    let a = alphaOf.get(n.f.layerId);
    if (a === undefined) {
      const L = g.layers.get(g.orderOf(n.f.layerId) ?? "");
      alphaOf.set(n.f.layerId, (a = (L?.opacity ?? 1) * g.globalOpacity));
    }
    if (a < 0.02) continue;
    const h = pointHeight(n.f, n.lat, n.lon, n.z, G);
    if (h === null) continue;
    const q = geodeticToCart(fig.a, fig.f, n.lat * D, n.lon * D, h);
    const rel: Vec3 = [q[0] - V.p0[0], q[1] - V.p0[1], q[2] - V.p0[2]];
    const d2 = rel[0] * rel[0] + rel[1] * rel[1] + rel[2] * rel[2];
    if (d2 > reach * reach) continue;
    const at = V.toCam(rel);
    const sel = g.selected === n.f.id || g.selection.includes(n.f.id);
    out.push({
      id: `gis:${n.f.id}`,
      at,
      dist: Math.sqrt(d2),
      label: (n.f.style.label ?? n.f.name) || "•",
      lights: [
        {
          at,
          // (E2) its colour and size as its layer's look sets them
          colour: sel ? `rgba(90, 220, 255, ${a})` : withAlpha((g.styleOf(n.f.layerId) && n.f.style.iconColour) || "rgb(255, 200, 70)", a),
          on: true,
          size: ((sel ? 3.5 : 2.5) * (n.f.style.pointSize ?? 4.5)) / 4.5,
        },
      ],
      r: 6,
      d2,
    });
  }
  out.sort((a, b) => a.d2 - b.d2);
  return out.slice(0, max).map(({ d2: _, ...m }) => m);
}
