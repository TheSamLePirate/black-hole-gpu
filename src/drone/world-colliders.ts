// The drone's collision set from the game's world (PLAN-DRONE-SIM-AAA §4.5, DS4): once a frame, what lies within reach of the
// drone — the scene's trees and its buildings' and decks' leaves (system/scenery-contact.ts solidsNear), the mesh cells' buildings
// (near-meshes.ts solidsNear, through setNearBuildingsSolids) — as colliders.ts's shapes in the flight's local frame. The same
// solids the walker stands on and the picture is drawn from: no second collision geometry.
//
// Frames: the scene's local metres map to the flight's exactly (both east-north-up frames on WGS84: colliders.ts frameMap); a mesh
// cell's (east, north) is its own map of latitude and longitude (building-cells.ts toCell), its heights over the ellipsoid: each
// corner goes back to latitude and longitude, then to ECEF, then into the flight's frame. A wall stays vertical in the flight's
// frame to the frames' tilt (≤ 0.05° over 5 km).

import type { Vec3 } from "../physics";
import { fromCell } from "../system/building-cells";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { crownOf, trunkOf } from "../system/forest";
import type { NearSolids, SceneryContact } from "../system/scenery-contact";
import { type Collider, cone, cylinder, ellipsoid, type EnuFrame, frameMap, prism } from "./colliders";
import { type Anchor, toEcef } from "./flight";

/** Where the world's solids come from (main.ts: the scene near the camera, the renderer's mesh cells; none: no set). */
export interface WorldSources {
  scenery(): SceneryContact | null;
  near(): NearSolids | null;
}

const DEG = Math.PI / 180;
const flightFrame = (a: Anchor): EnuFrame => ({ origin: a.origin, east: a.e, north: a.n, up: a.u });

/** The world's solids within `reach` [m] of the drone's centre `p` (its flight's local frame), as its colliders; `above`: only those whose top
 *  is over that height there (a far look for what is in the way: few of a city's). */
export function worldColliders(anchor: Anchor, p: ArrayLike<number>, reach: number, src: WorldSources, above = -Infinity): Collider[] {
  const out: Collider[] = [];
  const q = toEcef(anchor, p);
  const to = flightFrame(anchor);
  const S = src.scenery();
  if (S) {
    const map = frameMap(S.enu, to);
    // (that height in the scene's own frame, there)
    const high = above > -Infinity ? above + S.local(q)[2] - p[2]! : above;
    const { trees, leaves } = S.solidsNear(q, reach, high);
    for (const t of trees) {
      const trunk = trunkOf(t);

      if (trunk.radius > 0) {
        const [x, y, z0] = map(t.x, t.y, t.z);
        out.push(cylinder(x, y, trunk.radius, z0, z0 + (trunk.top - t.z)));
      }
      // (the crown as drawn near — its carving not taken off: a drone grazing it is in its leaves)
      const c = crownOf(t, true);
      if (c.cone) {
        const [x, y, top] = map(c.c[0], c.c[1], c.c[2]);
        out.push(cone(x, y, top, c.r[1], c.r[0]));
      } else {
        const [x, y, z] = map(c.c[0], c.c[1], c.c[2]);
        out.push(ellipsoid(x, y, z, c.r[0], c.r[1], c.r[2]));
      }
    }
    for (const L of leaves) {
      const seg = new Float64Array(L.seg.length);
      let z = 0;
      for (let i = 0; i < L.seg.length; i += 2) {
        const m = map(L.seg[i]!, L.seg[i + 1]!, L.bottom);
        seg[i] = m[0];
        seg[i + 1] = m[1];
        z += m[2];
      }
      // (its heights: the scene frame's, moved into the flight's at its corners' mean)
      const dz = z / (L.seg.length / 2) - L.bottom;
      out.push(prism(seg, L.bottom + dz, L.top + dz));
    }
  }
  const N = src.near();
  if (N) {
    const g = cartToGeodetic(WGS84_A, WGS84_F, q);
    for (const cell of N(g.lat / DEG, g.lon / DEG, reach)) {
      for (const L of cell.leaves) {
        // (its height over the flight's plane: the ellipsoid's own fall over a kilometre is 8 cm)
        if (L.top - anchor.h < above) continue;
        const seg = new Float64Array(L.seg.length);
        let z = 0;
        for (let i = 0; i < L.seg.length; i += 2) {
          const ll = fromCell(cell.origin, L.seg[i]!, L.seg[i + 1]!);
          const P = geodeticToCart(WGS84_A, WGS84_F, ll.lat * DEG, ll.lon * DEG, L.bottom);
          const m = local(anchor, P);
          seg[i] = m[0];
          seg[i + 1] = m[1];
          z += m[2];
        }
        const bottom = z / (L.seg.length / 2);
        out.push(prism(seg, bottom, bottom + (L.top - L.bottom)));
      }
    }
  }
  return out;
}

/** an ECEF point in the flight's local frame */
function local(a: Anchor, P: Vec3): Vec3 {
  const d = [P[0] - a.origin[0], P[1] - a.origin[1], P[2] - a.origin[2]];
  return [
    d[0]! * a.e[0] + d[1]! * a.e[1] + d[2]! * a.e[2],
    d[0]! * a.n[0] + d[1]! * a.n[1] + d[2]! * a.n[2],
    d[0]! * a.u[0] + d[1]! * a.u[1] + d[2]! * a.u[2],
  ];
}
