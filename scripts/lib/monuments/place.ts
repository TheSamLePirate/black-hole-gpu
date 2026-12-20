// A monument set on its footprint (docs/MONUMENTS.md): the OSM outline's centre and its long axis's bearing (the smallest
// rectangle around it), the model's own seen the same way, the heading that turns one onto the other — the half-turn chosen by
// the real front's bearing — and the Location that puts the model's centre on the outline's. Flat local frame around the
// outline (a few hundred metres: distances only; the height is the game's ground, `clampToGround`).

const D = Math.PI / 180;
/** metres a degree of latitude and of longitude at a latitude (WGS84, the meridian and prime vertical radii) */
export function metresPerDegree(lat: number): { lat: number; lon: number } {
  const a = 6378137,
    f = 1 / 298.257223563,
    e2 = f * (2 - f);
  const s = Math.sin(lat * D);
  const w = Math.sqrt(1 - e2 * s * s);
  const M = (a * (1 - e2)) / (w * w * w),
    N = a / w;
  return { lat: M * D, lon: N * Math.cos(lat * D) * D };
}

export type XY = [number, number];

function hull(ps: XY[]): XY[] {
  const p = ps.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: XY[] = [],
    up: XY[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop();
    lo.push(q);
  }
  for (const q of p.slice().reverse()) {
    while (up.length >= 2 && cr(up[up.length - 2]!, up[up.length - 1]!, q) <= 0) up.pop();
    up.push(q);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

export interface Rect {
  /** its centre (the frame's metres) */
  c: XY;
  /** its long side's bearing [deg, 0…180, clockwise from north] */
  bearing: number;
  long: number;
  short: number;
}
/** the smallest rectangle around points (rotating the hull's edges) */
export function minRect(ps: XY[]): Rect {
  const h = hull(ps);
  let best: Rect | null = null;
  let bestArea = Infinity;
  for (let i = 0; i < h.length; i++) {
    const a = h[i]!,
      b = h[(i + 1) % h.length]!;
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const c = Math.cos(ang),
      s = Math.sin(ang);
    let u0 = Infinity,
      u1 = -Infinity,
      v0 = Infinity,
      v1 = -Infinity;
    for (const p of h) {
      const u = p[0] * c + p[1] * s,
        v = -p[0] * s + p[1] * c;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area < bestArea - 1e-9) {
      bestArea = area;
      const uc = (u0 + u1) / 2,
        vc = (v0 + v1) / 2;
      const cx = uc * c - vc * s,
        cy = uc * s + vc * c;
      const du = u1 - u0,
        dv = v1 - v0;
      // (the long side's direction: along u (the edge) or across it)
      const dir = du >= dv ? ang : ang + Math.PI / 2;
      let bearing = 90 - dir / D;
      bearing = ((bearing % 180) + 180) % 180;
      best = { c: [cx, cy], bearing, long: Math.max(du, dv), short: Math.min(du, dv) };
    }
  }
  return best ?? { c: [0, 0], bearing: 0, long: 0, short: 0 };
}

/** an outline's area centroid (its ring, the frame's metres) */
export function centroid(ring: XY[]): XY {
  let A = 0,
    cx = 0,
    cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!,
      b = ring[(i + 1) % ring.length]!;
    const k = a[0] * b[1] - b[0] * a[1];
    A += k;
    cx += (a[0] + b[0]) * k;
    cy += (a[1] + b[1]) * k;
  }
  if (Math.abs(A) < 1e-9) return ring.reduce<XY>((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0]);
  return [cx / (3 * A), cy / (3 * A)];
}

/** a vector of the model's frame turned by a KML heading (clockwise seen from above) */
export const turn = (v: XY, headingDeg: number): XY => {
  const c = Math.cos(headingDeg * D),
    s = Math.sin(headingDeg * D);
  return [v[0] * c + v[1] * s, -v[0] * s + v[1] * c];
};

/** the angle between two bearings, modulo a full turn [deg, 0…180] */
export const bearingGap = (a: number, b: number) => {
  const d = (((a - b) % 360) + 360) % 360;
  return Math.min(d, 360 - d);
};
