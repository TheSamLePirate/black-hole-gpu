// The GIS viewer's « Aller à » (docs/PLAN-GIS-VIEWER-AAA.md §4; docs/PLAN-GIS-LUNE-MARS-AAA.md LM0): where to put the free
// camera to see a box whole — from the box's extent, its heights (the ground's or the data's highest), the view's field and
// shape. Not a fixed stand-off: a valley seen from 3 km over the ellipsoid can be under the Alps. Pure; body figure throughout.

import { WGS84_A } from "../system/ellipsoid";
import { bodyFigure, type GisBody } from "./body";
import { boxCentre, boxWidth, type LonLatBox } from "./crs";

export interface Framing {
  /** the camera's place [°] and height over the ellipsoid [m] */
  lat: number;
  lon: number;
  hM: number;
  /** the point looked at [°] and its height over the ellipsoid [m] */
  aimLat: number;
  aimLon: number;
  aimH: number;
  /** the distance to it [m] and the look's angle below the horizon [°] */
  dist: number;
  pitch: number;
}

const D = Math.PI / 180;

/** The radii of curvature at a latitude [m]: along the meridian, along the prime vertical. */
function radii(lat: number, body: GisBody = "earth") {
  const { a, f } = bodyFigure(body);
  if (f === 0) return { M: a, N: a };
  const e2 = f * (2 - f);
  const s = Math.sin(lat * D);
  const w = Math.sqrt(1 - e2 * s * s);
  return { M: (a * (1 - e2)) / (w * w * w), N: a / w };
}

/** The box's half-diagonal along the ground [m] (its east–west extent at its middle latitude). */
export function boxRadius(b: LonLatBox, body: GisBody = "earth"): number {
  const lat = (b.s + b.n) / 2;
  const { M, N } = radii(lat, body);
  const ew = boxWidth(b) * D * N * Math.cos(lat * D);
  const ns = (b.n - b.s) * D * M;
  return Math.hypot(ew, ns) / 2;
}

/**
 * Where to stand to see `box` whole. `fovV` the view's vertical field [°], `aspect` its width over its height; `hLow`/`hHigh`
 * the heights over the figure of the lowest and the highest things in the box [m] (the ground's, the data's). A point
 * (an empty box) is framed at `minDist`. Small and medium boxes are seen obliquely from the south (45°, more from far);
 * a box wider than ~0.12 of the body's radius from straight above, the globe's way. `pitch` another angle [°]; `over` the height
 * the camera keeps `clearance` above (by default the highest: a 3D object is framed from beside it, over its ground — `hLow`).
 */
export function frameBox(
  box: LonLatBox,
  o: {
    fovV: number;
    aspect: number;
    hLow: number;
    hHigh: number;
    minDist?: number;
    clearance?: number;
    pitch?: number;
    over?: number;
    body?: GisBody;
  },
): Framing {
  const body = o.body ?? "earth";
  const scale = bodyFigure(body).a / WGS84_A;
  const [lon, lat] = boxCentre(box);
  const r = boxRadius(box, body);
  const half = (Math.min(o.fovV, o.fovV * o.aspect) / 2) * D;
  // (a margin of a fifth round the box; the relief's own height as part of what must fit)
  const reach = Math.max(r * 1.2, (o.hHigh - o.hLow) * 0.6);
  const dist = Math.max(o.minDist ?? 600, reach / Math.tan(Math.max(half, 5 * D)));
  const farR = 750_000 * scale;
  const midR = 150_000 * scale;
  const pitch = o.pitch ?? (r > farR ? 90 : r > midR ? 65 : 45);
  const aimH = r > midR ? 0 : (o.hLow + o.hHigh) / 2;
  const back = dist * Math.cos(pitch * D);
  let hM = aimH + dist * Math.sin(pitch * D);
  // (never under what is highest in the box, nor too close above it)
  const clear = o.clearance ?? Math.max(150, dist * 0.08);
  hM = Math.max(hM, (o.over ?? o.hHigh) + clear);
  const { M } = radii(lat, body);
  const camLat = Math.max(-89.9, Math.min(89.9, lat - back / M / D));
  return { lat: camLat, lon, hM, aimLat: lat, aimLon: lon, aimH, dist, pitch };
}

/** A box round a point [°] of a radius [m]. */
export function boxAround(lat: number, lon: number, rM: number, body: GisBody = "earth"): LonLatBox {
  const { M, N } = radii(lat, body);
  const dLat = rM / M / D,
    dLon = rM / (N * Math.max(0.01, Math.cos(lat * D))) / D;
  const w = ((lon - dLon + 540) % 360) - 180,
    e = ((lon + dLon + 540) % 360) - 180;
  return { w, s: Math.max(-90, lat - dLat), e, n: Math.min(90, lat + dLat) };
}
