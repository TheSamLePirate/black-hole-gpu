// The drone's local collision set (PLAN-DRONE-SIM-AAA §4.5, DS4): what it can touch before the next frame, gathered once a frame
// from the world (drone/world-colliders.ts) and tested at every step against its spheres (its body, its four props) — never the
// whole world. Pure: shapes in the flight's local east-north-up frame (drone/flight.ts), metres; a sphere in, the deepest contact
// out (its depth, its outward normal, its material).
//
// The shapes are those the game already has for the walker, the same numbers the picture is drawn from:
//   - a prism: a building's or a bridge deck's footprint (its edges, scenery-data.ts leaves; near-meshes.ts's cells), between its
//     bottom and its top (its roof's height under the drone — roofs.ts planes —; a deck's intrados its plane less its thickness);
//   - a vertical cylinder: a trunk (forest.ts trunkOf);
//   - an axis-aligned ellipsoid: a broadleaf's crown (forest.ts crownOf), a shrub's dome;
//   - a cone, apex up: a conifer's crown.
// Each has its material: concrete (walls, roofs, decks), wood (trunks), foliage (crowns — soft, it grabs and breaks props).

export type Material = "concrete" | "wood" | "foliage" | "ground";

/** A material's contact: its stiffness (a share of the ground's — flight.ts SAG_M), its damping ratio, its friction, and how
 *  much of an impact's energy reaches the props (foliage: twigs in the props at any speed). */
export interface MaterialProps {
  stiffness: number;
  zeta: number;
  mu: number;
  /** the impact speed [m/s] above which a prop touching it is damaged; broken above twice that */
  damageMs: number;
}

/** ESTIMATED (no source: a game's choice, « à établir » against filmed crashes): hard walls stiff and little friction, wood a
 *  little softer, foliage soft, sticky, breaking props from 2 m/s. */
export const MATERIALS: Record<Material, MaterialProps> = {
  concrete: { stiffness: 1, zeta: 0.5, mu: 0.5, damageMs: 4 },
  wood: { stiffness: 0.6, zeta: 0.5, mu: 0.7, damageMs: 4 },
  foliage: { stiffness: 0.05, zeta: 1.5, mu: 1.2, damageMs: 2 },
  // (the ground's own contact is flight.ts's — its feet, its top, its props' rims —: only its damage speed is read here)
  ground: { stiffness: 1, zeta: 0.5, mu: 0.6, damageMs: 4 },
};

export type Collider =
  | {
      kind: "prism";
      /** its edges, x0 y0 x1 y1 each (a closed outline, holes as more edges) */
      seg: Float64Array;
      bottom: number;
      top: number;
      mat: Material;
      box: Box;
    }
  | { kind: "cyl"; x: number; y: number; r: number; z0: number; z1: number; mat: Material; box: Box }
  | { kind: "ell"; x: number; y: number; z: number; rx: number; ry: number; rz: number; mat: Material; box: Box }
  | { kind: "cone"; x: number; y: number; top: number; len: number; r0: number; mat: Material; box: Box };

/** an axis-aligned bounding box: min x, y, z, max x, y, z */
export type Box = [number, number, number, number, number, number];

/** A contact found: how deep the sphere is in [m], the outward normal (unit, local frame), the material. */
export interface Contact {
  depth: number;
  nx: number;
  ny: number;
  nz: number;
  mat: Material;
}

export const newContact = (): Contact => ({ depth: 0, nx: 0, ny: 0, nz: 1, mat: "concrete" });

// ---- making the shapes
export function prism(seg: ArrayLike<number>, bottom: number, top: number, mat: Material = "concrete"): Collider {
  const s = Float64Array.from(seg);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i < s.length; i += 2) {
    x0 = Math.min(x0, s[i]!);
    x1 = Math.max(x1, s[i]!);
    y0 = Math.min(y0, s[i + 1]!);
    y1 = Math.max(y1, s[i + 1]!);
  }
  return { kind: "prism", seg: s, bottom, top, mat, box: [x0, y0, bottom, x1, y1, top] };
}
export const cylinder = (x: number, y: number, r: number, z0: number, z1: number, mat: Material = "wood"): Collider => ({
  kind: "cyl",
  x,
  y,
  r,
  z0,
  z1,
  mat,
  box: [x - r, y - r, z0, x + r, y + r, z1],
});
export const ellipsoid = (x: number, y: number, z: number, rx: number, ry: number, rz: number, mat: Material = "foliage"): Collider => ({
  kind: "ell",
  x,
  y,
  z,
  rx,
  ry,
  rz,
  mat,
  box: [x - rx, y - ry, z - rz, x + rx, y + ry, z + rz],
});
export const cone = (x: number, y: number, top: number, len: number, r0: number, mat: Material = "foliage"): Collider => ({
  kind: "cone",
  x,
  y,
  top,
  len,
  r0,
  mat,
  box: [x - r0, y - r0, top - len, x + r0, y + r0, top],
});

/** A sphere's box meets a collider's. */
export const boxHit = (b: Box, px: number, py: number, pz: number, r: number) =>
  px + r > b[0] && px - r < b[3] && py + r > b[1] && py - r < b[4] && pz + r > b[2] && pz - r < b[5];

// ---- a sphere against one shape
const set = (out: Contact, depth: number, nx: number, ny: number, nz: number, mat: Material) => {
  out.depth = depth;
  out.nx = nx;
  out.ny = ny;
  out.nz = nz;
  out.mat = mat;
  return true;
};

/**
 * The sphere (centre p, radius r) against a vertical solid whose horizontal section at the sphere's height is known by `inside`
 * (the centre within the section), `dEdge` (the centre's distance to the section's outline), its nearest outline point (ex, ey),
 * between `bottom` and `top`: outside, the nearest point of the solid; inside, the shortest way out (sideways, up, down).
 */
function vertical(
  px: number,
  py: number,
  pz: number,
  r: number,
  inside: boolean,
  dEdge: number,
  ex: number,
  ey: number,
  bottom: number,
  top: number,
  mat: Material,
  out: Contact,
): boolean {
  if (inside) {
    // (within its outline: out by the nearest face — the side's outward normal from the centre to the outline; over its top or
    // under its bottom, within the radius — sphereContact's box test leaves no other —, the same rule gives that face's overlap)
    const up = top - pz,
      down = pz - bottom;
    if (dEdge <= up && dEdge <= down) {
      const d = dEdge || 1e-9;
      return set(out, dEdge + r, (ex - px) / d, (ey - py) / d, 0, mat);
    }
    return up <= down ? set(out, up + r, 0, 0, 1, mat) : set(out, down + r, 0, 0, -1, mat);
  }
  const zc = pz < bottom ? bottom : pz > top ? top : pz;
  const dx = px - ex,
    dy = py - ey,
    dz = pz - zc;
  const d = Math.hypot(dx, dy, dz);
  if (d >= r) return false;
  return d > 1e-9 ? set(out, r - d, dx / d, dy / d, dz / d, mat) : set(out, r, 0, 0, 1, mat);
}

/** The sphere against one collider: true and `out` filled when they overlap. */
export function sphereContact(c: Collider, px: number, py: number, pz: number, r: number, out: Contact): boolean {
  if (!boxHit(c.box, px, py, pz, r)) return false;
  switch (c.kind) {
    case "prism": {
      const s = c.seg;
      let inside = false,
        best = Infinity,
        ex = px,
        ey = py;
      for (let i = 0; i < s.length; i += 4) {
        const x = s[i]!,
          y = s[i + 1]!,
          dx = s[i + 2]! - x,
          dy = s[i + 3]! - y;
        const L = dx * dx + dy * dy;
        const t = L > 0 ? Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / L)) : 0;
        const qx = x + t * dx,
          qy = y + t * dy;
        const d = (px - qx) ** 2 + (py - qy) ** 2;
        if (d < best) {
          best = d;
          ex = qx;
          ey = qy;
        }
        if (y > py !== s[i + 3]! > py && px < x + ((py - y) * dx) / dy) inside = !inside;
      }
      return vertical(px, py, pz, r, inside, Math.sqrt(best), ex, ey, c.bottom, c.top, c.mat, out);
    }
    case "cyl": {
      const dx = px - c.x,
        dy = py - c.y;
      const rho = Math.hypot(dx, dy);
      const ux = rho > 1e-9 ? dx / rho : 1,
        uy = rho > 1e-9 ? dy / rho : 0;
      return vertical(px, py, pz, r, rho < c.r, Math.abs(c.r - rho), c.x + ux * c.r, c.y + uy * c.r, c.z0, c.z1, c.mat, out);
    }
    case "cone": {
      // (its section at the sphere's height, clamped to the cone: a disc of radius r0·(top − z)/len)
      const z = Math.max(c.top - c.len, Math.min(c.top, pz));
      const R = (c.r0 * (c.top - z)) / c.len;
      const dx = px - c.x,
        dy = py - c.y;
      const rho = Math.hypot(dx, dy);
      const ux = rho > 1e-9 ? dx / rho : 1,
        uy = rho > 1e-9 ? dy / rho : 0;
      return vertical(px, py, pz, r, rho < R, Math.abs(R - rho), c.x + ux * R, c.y + uy * R, c.top - c.len, c.top, c.mat, out);
    }
    case "ell": {
      // (the ellipsoid grown by the radius: inside it when the scaled distance q is under 1; the normal its gradient; the depth the
      // way out along the ray from its centre, (1 − q)·|p − c|/q — exact on its axes, an estimate between them)
      const ax = c.rx + r,
        ay = c.ry + r,
        az = c.rz + r;
      const qx = (px - c.x) / ax,
        qy = (py - c.y) / ay,
        qz = (pz - c.z) / az;
      const q = Math.hypot(qx, qy, qz);
      if (q >= 1) return false;
      let nx = qx / ax,
        ny = qy / ay,
        nz = qz / az;
      const n = Math.hypot(nx, ny, nz);
      // (at its very centre — nx, ny under 1e-12 there —: out upwards)
      if (n < 1e-12) nz = 1;
      else {
        nx /= n;
        ny /= n;
        nz /= n;
      }
      const dist = Math.hypot(px - c.x, py - c.y, pz - c.z);
      return set(out, q > 1e-9 ? ((1 - q) * dist) / q : Math.min(ax, ay, az), nx, ny, nz, c.mat);
    }
  }
}

/** (DS5) The highest roof or deck — a prism's top — under a point (x, y) at or below z + 0,1 m, from the set: the surface a rotor's
 *  ground effect sees there (−Infinity: none; the trees' crowns, porous, left out — ESTIMATED). */
export function floorUnder(list: readonly Collider[], x: number, y: number, z: number): number {
  let best = Number.NEGATIVE_INFINITY;
  for (const c of list) {
    if (c.kind !== "prism" || !(c.top <= z + 0.1) || !(c.top > best)) continue;
    if (x < c.box[0] || x > c.box[3] || y < c.box[1] || y > c.box[4]) continue;
    const s = c.seg;
    let inside = false;
    for (let i = 0; i < s.length; i += 4) {
      const y0 = s[i + 1]!,
        y1 = s[i + 3]!;
      if (y0 > y !== y1 > y && x < s[i]! + ((y - y0) * (s[i + 2]! - s[i]!)) / (y1 - y0)) inside = !inside;
    }
    if (inside) best = c.top;
  }
  return best;
}

/** The deepest contact of the sphere with the set (false: none). */
export function deepestContact(list: readonly Collider[], px: number, py: number, pz: number, r: number, out: Contact): boolean {
  const k = scratch;
  let hit = false;
  for (const c of list) {
    if (!sphereContact(c, px, py, pz, r, k)) continue;
    if (!hit || k.depth > out.depth) {
      out.depth = k.depth;
      out.nx = k.nx;
      out.ny = k.ny;
      out.nz = k.nz;
      out.mat = k.mat;
      hit = true;
    }
  }
  return hit;
}
const scratch = newContact();

// ---- from another local frame into the flight's
/** An east-north-up frame: its origin and axes, ECEF. */
export interface EnuFrame {
  origin: ArrayLike<number>;
  east: ArrayLike<number>;
  north: ArrayLike<number>;
  up: ArrayLike<number>;
}

/** The map from a source frame's local coordinates to the flight's (both ENU frames tangent to the WGS84 ellipsoid near each
 *  other: a rotation and a translation, exact). */
export function frameMap(from: EnuFrame, to: EnuFrame): (x: number, y: number, z: number) => [number, number, number] {
  const ax = [from.east, from.north, from.up];
  const d = [0, 1, 2].map((i) => (from.origin[i] ?? 0) - (to.origin[i] ?? 0));
  const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  // M[row][col]: the source's axis col along the target's axis row
  const M = [to.east, to.north, to.up].map((t) => ax.map((a) => dot(a, t)));
  const o = [to.east, to.north, to.up].map((t) => dot(d, t));
  return (x, y, z) => [
    o[0]! + M[0]![0]! * x + M[0]![1]! * y + M[0]![2]! * z,
    o[1]! + M[1]![0]! * x + M[1]![1]! * y + M[1]![2]! * z,
    o[2]! + M[2]![0]! * x + M[2]![1]! * y + M[2]![2]! * z,
  ];
}
