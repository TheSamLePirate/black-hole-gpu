// The runway the flown Shuttle comes down to, lit for it (docs/PLAN-NAVETTE-HELICOPTERES.md N18; src/shuttle/runway-lights.ts): which
// runway, which end — the one behind it as it lands —, its lights about the view, the xenon lamps' own light by night
// (renderer.runwayFlood). Any long runway: Kennedy, Edwards, the abort's across the Atlantic — each was equipped so.

import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { EARTH_RUNWAYS, type RunwayFrame } from "../game/sites";
import type { Vec3 } from "../math/vec3";
import type { Renderer } from "../renderer";
import { beamAt, type Place, runwayLights, xenonAt } from "../shuttle/runway-lights";
import type { RunwayFlood } from "../shuttle/xenon-renderer";
import { bodyFixedOf, groundRelief } from "../system/our-surface";
import { geodeticOf } from "../world/approach-lights";
import { hazeSigma } from "../world/lighthouses/beams";
import { sunLevel } from "./launchpad";
import { earthView } from "./netcraft";

/** seen lit within this of the runway, under this height over it [m] */
const NEAR = 28_000,
  UNDER = 9000;
/** a runway long and wide enough for it [m] */
const LONG = 2400,
  HALF = 20;
/** the clear night's haze, over the sea's marsh [m of visibility] */
const VISIBILITY = 18_000;

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** An end of a runway: its threshold on its ground, the way landed, its right, its up (body-fixed [m]). */
interface End {
  key: string;
  frame: RunwayFrame;
  T: Vec3;
  along: Vec3;
  right: Vec3;
  up: Vec3;
}
const endOf = (f: RunwayFrame, far: boolean): End => {
  const s = far ? -1 : 1;
  const o = f.origin.map((v, i) => v + (far ? f.along[i]! * f.len : 0)) as Vec3;
  const g = geodeticOf(o);
  const h = groundRelief("earth", bodyFixedOf("earth", g.lat, g.lon, 0));
  return {
    key: `${f.site.name}|${Math.round(f.site.rwy ?? 0)}|${far ? 1 : 0}`,
    frame: f,
    T: o.map((v, i) => v + f.p[i]! * h) as Vec3,
    along: f.along.map((v) => v * s) as Vec3,
    right: f.across.map((v) => v * s) as Vec3,
    up: [...f.p],
  };
};
/** a body-fixed point in an end's frame: along it, across it, over it — the Earth's curve taken off */
const placeIn = (E: End, p: readonly number[]): Place => {
  const d = [p[0]! - E.T[0], p[1]! - E.T[1], p[2]! - E.T[2]];
  const a = dot(d, E.along),
    c = dot(d, E.right);
  return [a, c, dot(d, E.up) + (a * a + c * c) / 1.2742e7];
};

/** The runway end the craft at `p` (body-fixed [m]), at `v` over the ground, comes down to or rolls on; `held`: the one it had — kept on
 *  the ground, whatever its way there. Null: none within reach. */
export function runwayEnd(p: Vec3, v: Vec3, onGround: boolean, held: string | null): End | null {
  let best: { f: RunwayFrame; d: number; a: number } | null = null;
  for (const f of EARTH_RUNWAYS) {
    if (f.len < LONG || f.halfWidth < HALF || f.world?.measuring) continue;
    const d = [p[0] - f.origin[0], p[1] - f.origin[1], p[2] - f.origin[2]];
    const a = dot(d, f.along),
      c = dot(d, f.across);
    const off = Math.hypot(a - Math.min(Math.max(a, 0), f.len), c);
    if (off < NEAR && (!best || off < best.d)) best = { f, d: off, a };
  }
  if (!best) return null;
  const { f } = best;
  const way = dot(v, f.along);
  const base = `${f.site.name}|${Math.round(f.site.rwy ?? 0)}|`;
  // (on its wheels or turning about: the end it had; new to it: the way it goes, at rest the nearer end behind it)
  const keep = held?.startsWith(base) && (onGround || Math.abs(way) < 40);
  const far = keep ? held!.endsWith("1") : Math.abs(way) > 5 ? way < 0 : best.a > f.len / 2;
  const E = endOf(f, far);
  return placeIn(E, p)[2] < UNDER ? E : null;
}

/** What the view shows of it: the lights' glares and, by night, the xenon lamps' light (null by day) — `lit`: as lit as that, whatever the
 *  Sun. Null: no runway near, no Shuttle down there. */
export function shuttleRunway(
  c: CameraController,
  view: CameraController = c,
  lit?: number,
): { glares: Renderer["combatGlares"]; flood: RunwayFlood | null } | null {
  if (fleet.active !== "shuttle" || !c.shuttle || c.ascent || c.pads.on) return null;
  const O = earthView(c),
    E = earthView(view);
  if (!O?.fr || !E) return null;
  const R = runwayEnd(O.p0, O.toEarth(O.fr.vRel as Vec3), !!(c.ourLanded || c.rolling), c.shuttle.runway);
  c.shuttle.runway = R?.key ?? null;
  if (!R) return null;
  const hw = R.frame.halfWidth;
  const night = lit ?? sunLevel(c, R.frame.site);
  const cam = (b: readonly number[]) => E.toCam(E.toHome(b as Vec3));
  const at = (q: Place): Vec3 => {
    // (along the ground as the Earth curves)
    const h = q[2] - (q[0] * q[0] + q[1] * q[1]) / 1.2742e7;
    return cam([0, 1, 2].map((i) => R.T[i]! + R.along[i]! * q[0] + R.right[i]! * q[1] + R.up[i]! * h - E.p0[i]!));
  };
  // (where the view's eye is: from its place, back along the camera's own way to it — the lights' colours by their slopes need no more)
  const eye = placeIn(R, E.p0);
  const lights = runwayLights(eye, hw, night, night);
  const lamps = xenonAt(hw);
  const craft = placeIn(R, O.p0);
  const W = view.weatherNow ?? c.weatherNow;
  return {
    glares: lights.map((l) => ({ rel: at(l.at), r: l.r, rgb: l.rgb, small: l.small })),
    flood:
      night > 0
        ? {
            level: night,
            at: at([0, 0, 0]),
            along: cam(R.along),
            right: cam(R.right),
            up: cam(R.up),
            len: R.frame.len,
            halfWidth: hw,
            lamps: [at(lamps[0]), at(lamps[1])],
            onCraft: [beamAt(lamps[0], craft), beamAt(lamps[1], craft)],
            haze: hazeSigma(Math.min(W?.visibility ?? VISIBILITY, VISIBILITY)),
          }
        : null,
  };
}
