// The CameraController — the camera rig: the mounts, the views of the ship.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { softHeight } from "../camera/speed";
import { timeRate } from "../clock";
import { blToCartesian, cameraFrame, homePosition, setHolePose, setHomePose } from "../camera";
import type { Vec3 } from "../physics";
import {
  aberrateRep,
  availableBodies,
  bodyCentre,
  bodyDistance,
  type Body,
  bodyVelocity,
  bodyMass,
  bodyRadius,
  isCraft,
  isCraftLike,
  isOurBody,
  isOurs,
  onOurSide,
  ourTarget,
} from "../targeting";
import { groundR, planetFrame, toGlobal, toLocal, zamoBeta } from "../landing";
import { toU } from "../pilot";
import { mouth, sphericalFrame } from "../wormhole";
import { ourState, repToHomeVec } from "../system/our-side";
import {
  altitudeOver,
  ourLevelAt,
  figureUp,
  fromBodyFixed,
  gearHeight,
  cameraFloor,
  diveUnder,
  groundAboveSphere,
  groundVelocity,
  solidBody,
  toBodyFixed,
} from "../system/our-surface";
import { waveDive } from "../sea/under-wave";
import { M_METRES, seenFrom, solarBody } from "../system/solar";
import { giantTop } from "../system/giant-clouds";
import { cross, dot as dot3, lin, sub as sub3 } from "../math/vec3";

import { blendCurve, lookQ, qAxes, qSlerp } from "../cine/follow";
import type { V3 } from "../cine/rig";
import { viewBlend } from "./camrig";
import { clearStand, sceneryContact } from "../system/scenery-contact";
import { drawnRefractivity, refractDirection } from "../system/refraction";
import { eclOf } from "../system/orientation";
import { fleet } from "../fleet";
import { VESSEL_IDS } from "../vessels";
import type { CameraController } from "../controls";
import { add3, clamp, unitV } from "./util";

declare module "../controls" {
  interface CameraController {
    rigOrbits: typeof rigOrbits;
    rigWorld: typeof rigWorld;
    rigBody: typeof rigBody;
    rigNearest: typeof rigNearest;
    rigPlace: typeof rigPlace;
    rigStep: typeof rigStep;
    sceneCut: typeof sceneCut;
    reliefUnder: typeof reliefUnder;
    rigFix: typeof rigFix;
    rigUnfix: typeof rigUnfix;
    rigStatus: typeof rigStatus;
    groundHold: typeof groundHold;
    surfaceDistance: typeof surfaceDistance;
    nearestBody: typeof nearestBody;
    followFF: typeof followFF;
    cameraBodyPos: typeof cameraBodyPos;
  }
}

/** Around a planet, a moon (the rig), not the classic orbit's hole, star, mouth. */
function rigOrbits(this: CameraController) {
  const s = this.s;
  return s.rotation === "orbit" && !this.piloting && !s.ship && !["hole", "wormhole", "star", "barycentre"].includes(s.target);
}

/** The camera's place and axes as world vectors (our side: the home frame; else the hole's map). */
function rigWorld(this: CameraController): { ours: boolean; X: Vec3; fwd: Vec3; up: Vec3; right: Vec3 } | null {
  const s = this.s;
  const cam = cameraFrame(s);
  if (onOurSide(s, cam)) {
    const X = homePosition(s);
    if (!X) return null;
    const w = mouth(s).w;
    const v = (c: Vec3) => repToHomeVec(w, cam.ell, cam.n, c);
    return { ours: true, X, fwd: unitV(v(cam.fwd)), up: unitV(v(cam.up)), right: unitV(v(cam.right)) };
  }
  if (cam.region !== "hole") return null;
  const X = blToCartesian(cam.r, cam.theta, cam.phi);
  const f = sphericalFrame(X);
  const v = (c: Vec3) => add3(f.er, f.et, f.ep, c);
  return { ours: false, X, fwd: v(cam.fwd), up: v(cam.up), right: v(cam.right) };
}

/** A body the camera can move with: its centre, velocity, radius [M] (none: the hole, the mouth…). */
function rigBody(this: CameraController, b: Body | null, ours: boolean, t: number): { id: Body; C: Vec3; V: Vec3; R: number } | null {
  const s = this.s;
  if (!b || b === "hole" || b === "barycentre" || b === "wormhole") return null;
  if (ours) {
    if (isCraftLike(b)) {
      // (the space station, a craft: around it, moving with it)
      const T = ourTarget(s, b, t);
      return { id: b, C: T.pos, V: T.vel, R: T.radius };
    }
    if (!isOurBody(b)) return null;
    const st = ourState(b, t);
    return { id: b, C: st.pos, V: st.vel, R: solarBody(b)!.radius };
  }
  if (isOurs(b) || (b === "star" && !s.sun)) return null;
  return { id: b, C: bodyCentre(s, b, t), V: bodyVelocity(s, b, t), R: bodyRadius(s, b) };
}

/** The body nearest the camera (in its radii from its surface), within 40 of them. */
function rigNearest(this: CameraController, ours: boolean, X: Vec3, t: number, only?: (b: Body) => boolean) {
  let best: ReturnType<CameraController["rigBody"]> = null;
  let bd = 40;
  for (const b of availableBodies(this.s, cameraFrame(this.s))) {
    if (only && !only(b)) continue;
    const r = this.rigBody(b, ours, t);
    if (!r) continue;
    const d = (Math.hypot(...sub3(X, r.C)) - r.R) / r.R;
    if (d < bd) (bd = d), (best = r);
  }
  return best;
}

/** Places the camera (world vectors) moving at V (coordinate velocity: the body's). */
function rigPlace(this: CameraController, ours: boolean, X: Vec3, fwd: Vec3, up: Vec3, V: Vec3) {
  const s = this.s;
  // (a new aim: turned to from where the view looked — controller/camrig.ts's blend)
  const T = this.rig.turn;
  if (T) {
    T.t = Math.min(1, T.t + this.rig.dt / T.T);
    const B = viewBlend(s);
    const q = qSlerp(T.q, lookQ(fwd as V3, up as V3), blendCurve(B.style === "cut" ? "easeInOut" : B.style, T.t));
    const [, y, z] = qAxes(q);
    fwd = z as Vec3;
    up = y as Vec3;
    if (T.t >= 1) this.rig.turn = null;
  }
  if (ours) setHomePose(s, X, fwd, up, V);
  else {
    const f = sphericalFrame(X);
    const b = zamoBeta(X, V, s.spin);
    const bl = Math.hypot(...b);
    setHolePose(s, X, fwd, up, add3(f.er, f.et, f.ep, bl > 0.99 ? lin(b, 0.99 / bl, b, 0) : b));
  }
  s.motion = "geodesic";
  this.targetDistance = s.distance;
  this.targetL = s.whL;
  this.written = "";
  this.rig.placed = [s.anchor, s.whL, s.distance, s.inclination, s.azimuth].join();
}

/** A direction as the Earth's air shows it from a place (its zenith): the refraction the frame is drawn with. */
const refracted = (id: Body, d: Vec3, zen: Vec3): Vec3 => (id === "earth" ? (refractDirection(d, zen, drawnRefractivity()) as Vec3) : d);

/** How far a tripod stands from a craft parked [m, from its centre]: outside the longest hull that lands — the
 *  F-35's 15.4 m, half of it and a little —, a walker's place beside the craft (9 m off) kept. */
const CRAFT_CLEAR_M = 8;
/** The crafts standing within 100 m of a place on the Earth [M, body-fixed]: their centres [m, body-fixed]. */
function parkedNear(q: Vec3, t: number, mR: number): Vec3[] {
  const out: Vec3[] = [];
  for (const v of VESSEL_IDS) {
    // (its place as drawn, not integrated afresh: a parked craft's is its ground's)
    const p = fleet.pose(v, t, false, false);
    if (!p) continue;
    const c = toBodyFixed("earth", p.X as Vec3, t);
    if (Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]) * mR < 100) out.push([c[0] * mR, c[1] * mR, c[2] * mR]);
  }
  return out;
}

/** Another scene: its view placed as it is, not turned to from the one before, on the body it is by — a tripod kept the last
 *  scene's: from a view on the Earth to one on the Moon, the camera was carried by the Earth's turn, 28 km/s at the Moon's
 *  distance, under its ground (31 Dec 2026). */
function sceneCut(this: CameraController) {
  this.rig.cut = true;
  this.rig.ref = null;
  this.rig.key = "";
}

/** One frame of the rig; false: not its to move (the classic camera then does). */
function rigStep(this: CameraController, dt: number, move: number[], fast: boolean, boost = 1): boolean {
  const s = this.s;
  const R = this.rig;
  const mode = s.rotation;
  R.on = false;
  if (this.piloting || s.ship || this.flyMode || (mode === "orbit" && !this.rigOrbits())) return false;
  const w = this.rigWorld();
  if (!w) return false;
  // (moved by something else since the rig placed it — a scene, a jump: from where it is now)
  const where = [s.anchor, s.whL, s.distance, s.inclination, s.azimuth].join();
  if (R.key && R.placed && where !== R.placed) R.key = "";
  // two times: now — where the camera is was placed for it (read it then) — and the time the frame shows
  // (the simulation moves its clock on after this step): the camera placed for that. Placed for now, it
  // lagged the world it stands on by a frame's motion — 30 km/s × a frame: the ground shook
  const tNow = this.nowTime();
  const t = Number.isFinite(this.frameEnd) ? this.frameEnd : tNow + (s.animate && timeRate(s) > 0 ? dt * timeRate(s) : 0);
  // the body it moves with: the target (around, following), else the nearest (free: the nearest now,
  // taking over when much nearer; the tripod: the one it stands on)
  let ref = mode === "orbit" || mode === "follow" ? this.rigBody(s.target, w.ours, t) : this.rigBody(R.ref, w.ours, t);
  if (mode === "free" || mode === "tripod") {
    const n = this.rigNearest(w.ours, w.X, tNow);
    const dist = (b: NonNullable<typeof ref>) => (Math.hypot(...sub3(w.X, this.rigBody(b.id, w.ours, tNow)?.C ?? b.C)) - b.R) / b.R;
    if (!ref || (mode === "free" && n && n.id !== ref.id && dist(n) < 0.7 * dist(ref)) || (mode === "free" && dist(ref) > 60)) ref = n;
  }
  // (the body as the frame shows it)
  if (ref) ref = this.rigBody(ref.id, w.ours, t);
  if (!ref) {
    R.key = "";
    R.ref = null;
    return false;
  }
  R.on = true;
  R.dt = dt;
  const key = `${mode}|${s.target}|${ref.id}|${w.ours}`;
  // (the camera from the body, both now)
  const rel = sub3(w.X, this.rigBody(ref.id, w.ours, tNow)!.C);
  const mR = 1476.625 * s.massSolar; // metres per M
  if (key !== R.key) {
    // (a new behaviour, target or body: from where the camera is)
    R.key = key;
    R.ref = ref.id;
    R.off = rel;
    R.vel = [0, 0, 0];
    R.dolly = 0;
    R.yawOff = R.pitchOff = 0;
    const d = Math.hypot(...rel);
    // (no nearer than 50 m — a drone of a GIS track played — PLAN-DRONE-AAA D2 —, 0.35 m across: 2.5 m, else it is a speck)
    R.alt = Math.max(d - ref.R, (String(ref.id).startsWith("drn:") ? 2.5 : 50) / mR);
    R.az = (Math.atan2(rel[1], rel[0]) * 180) / Math.PI;
    R.el = (Math.asin(clamp(rel[2] / d, -1, 1)) * 180) / Math.PI;
    // (a scene's tripod — a cut — on the ground place it was given, body-fixed: from the camera's place it stood where the
    // camera had drifted to by its first frame here — the boot's ~9 s of geodesic fall and the world's turn: Monument Valley's
    // Mittens 2.5 km off, behind the view, 2 Nov 2026)
    // (the pin kept until the player moves — a slow boot re-keys the rig after its steps: a recompiled kernel, 29 s —; taken
    // only within 5 km of the camera — the boot's drift, 2.5 km at most —: a jump elsewhere not sent back to the scene)
    const here = mode === "tripod" ? this.rigFix(ref.id, w.ours, w.X, tNow) : null;
    const near = !!(here && R.pin && Math.hypot(...sub3(here, R.pin.q)) * mR < 5000);
    if (R.pin && !near) R.pin = null;
    const given = mode === "tripod" && w.ours && R.pin?.body === ref.id ? R.pin.q : null;
    R.fixed = mode === "tripod" ? (given ? ([...given] as Vec3) : here) : null;
    R.look = null;
    // (the view turned to its new aim from where it looked)
    // (a scene, a multiple exposure's frame: a cut — no turn from the aim before)
    R.turn = R.placed && !R.cut ? { q: lookQ(w.fwd as V3, w.up as V3), t: 0, T: Math.max(0.5, viewBlend(s).time) } : null;
    R.cut = false;
  }
  // (a scene's ground place, held over its first steps — the behaviour unchanged, a tripod already: taken all the same —;
  // the player's first move lets it go. Its steps counted only where it holds the tripod: counted from the scene's start, they
  // ran out during the boot — the Earth not yet ours —, its next change of key fixed the tripod where the camera had drifted
  // to: the Grand Canyon 500 m south of Hopi Point, in the forest, one run in two. Past its steps, kept for the key's changes)
  if (R.pin && move.some((x) => x !== 0)) R.pin = null;
  if (mode === "tripod" && w.ours && R.pin?.body === ref.id && R.pin.steps > 0) {
    R.fixed = [...R.pin.q] as Vec3;
    R.pin.steps--;
  }
  // the keys' speed: 0.8 × the height above the surface per second (a metre at least), Shift × 3
  // (fixed on the world: from where it is fixed — the camera's last place is a frame behind the world)
  // (a spectator: no faster than its distance to the ship either — two metres a second at least by it)
  // (the nearest taken softly among all the worlds — camera/speed.ts —: no jump of speed when another becomes it)
  const others: number[] = [];
  if (mode === "free")
    for (const b of availableBodies(s, cameraFrame(s))) {
      if (b === ref.id) continue;
      const o = this.rigBody(b, w.ours, tNow);
      if (o && o.R > 0) others.push(Math.hypot(...sub3(w.X, o.C)) - o.R);
    }
  // (a giant of ours: no ground — the height over its sphere (its equatorial radius) is nothing over its clouds, 170 km up at
  // 12° S, 4 600 km at Jupiter's poles: the keys crawled there at a metre a second, the clouds never reached. The distance
  // to its cloud tops instead — the top of its highest deck over its 1 bar ellipsoid —, 3 km at least: through the decks at
  // a few km a second; below them, no more than the distance to the floor (a hundredth of the radius down: `floor` below)
  // — PLAN-PLANETES-AAA P11)
  const gas = w.ours && solarBody(ref.id)?.surface === "gas";
  const giantAbove = () => {
    // (its cloud tops at their pressure — PLAN-GEANTES-VOLUME V4: lower at the poles, three quarters at Saturn's)
    const lv = ourLevelAt(ref.id, w.X, tNow);
    const hb = lv.h,
      top = giantTop(ref.id) * lv.s,
      bottom = -0.01 * ref.R * mR;
    return Math.max(hb >= top ? hb - top : Math.min(top - hb, hb - bottom), 3e3) / mR;
  };
  const gargSolid = !w.ours && ["miller", "mann", "edmunds"].includes(ref.id);
  const above = gas
    ? giantAbove()
    : gargSolid && R.fixed
      ? (() => {
          const Fn = planetFrame(ref.id as "miller" | "mann" | "edmunds", tNow, s.spin, s.massSolar);
          const over = Math.hypot(...R.fixed) - groundR(Fn, R.fixed);
          // (under Miller's wave, by the water over it: its keys else stopped at the surface)
          return ref.id === "miller" ? Math.abs(over) : over;
        })()
      : Math.hypot(...(R.fixed ?? (mode === "follow" || mode === "free" ? R.off : rel))) -
        ref.R -
        this.reliefUnder(this.rigBody(ref.id, w.ours, tNow)!, w, tNow) / mR;
  const h = Math.max(softHeight([Math.max(above, 1 / mR), this.nearShip, ...others]), (Number.isFinite(this.nearShip) ? 2 : 1) / mR);
  // (the keys held: the boost — a tripod's 1.4 m/s at a tap, hundreds of m/s held a while)
  // (near a solid world of ours: no more than the height over its ground as drawn and flown — the gear's —: the
  // sphere and its relief alone made a tripod's 1.7 m some hundreds, its keys a few hundred m/s)
  const body = this.rigBody(ref.id, w.ours, tNow);
  const hg = w.ours && body && solidBody(ref.id) && h * mR < 1e5 ? Math.max(gearHeight(ref.id, w.X, tNow), 1) / mR : Infinity;
  // (a tripod walks at 4 m/s at least — its 1.7 m would make it a stroll's 1.4 —, the boost on that)
  const hv = mode === "tripod" ? Math.max(Math.min(h, hg), 5 / mR) : Math.min(h, hg);
  const v = 0.8 * hv * this.flySpeed * (fast ? 3 : 1) * boost;
  const want = lin(lin(w.fwd, move[0]! * v, w.right, move[1]! * v), 1, w.up, move[2]! * v);
  R.vel = lin(R.vel, 1, sub3(want, R.vel), 1 - Math.exp(-dt / 0.12));
  if (!move.some((x) => x !== 0) && Math.hypot(...R.vel) < 1e-3 * h) R.vel = [0, 0, 0]; // (glided to a stop: a thousandth of the height per second)
  const step = lin(R.vel, dt, w.fwd, R.dolly * h);
  R.dolly = 0;
  // (a metre and a half over their ground; into Edmunds's near sea, down to its bed — PLAN-MER-EDMUNDS-AAA ME4; under Miller's giant
  // waves, a few metres down and up with them — sea/under-wave.ts)
  const gargFloor = (F: ReturnType<typeof planetFrame>, q: Vec3) => {
    const d = Math.hypot(...q) || F.R,
      dive = ref!.id === "edmunds" ? diveUnder("edmunds", Math.asin(q[2] / d), Math.atan2(q[1], q[0])) : 0;
    const g = groundR(F, q);
    if (ref!.id === "miller") return g + (1.5 - waveDive((g - F.R) * F.mPerM)) / F.mPerM;
    return g + (dive > 0 ? 1 - dive : 1.5) / F.mPerM;
  };
  const clampGargFixed = (q: Vec3, time: number): Vec3 => {
    const F = planetFrame(ref!.id as "miller" | "mann" | "edmunds", time, s.spin, s.massSolar);
    const d = Math.hypot(q[0], q[1], q[2]) || F.R;
    const minR = gargFloor(F, q);
    if (d < minR) {
      const k = minR / d;
      return [q[0] * k, q[1] * k, q[2] * k];
    }
    return q;
  };
  const floor = (X: Vec3) => {
    // Gargantua's solid planets (Miller, Mann, Edmunds) move up to 6 655 km/s (111 km/frame): always evaluate
    // floor directly in planetFrame(t) so stale ref.C(tNow) NEVER lets the camera go underground or pushes it up!
    if (gargSolid) {
      const F = planetFrame(ref!.id as "miller" | "mann" | "edmunds", t, s.spin, s.massSolar);
      const xi = toLocal(F, X, F.V).xi;
      const d = Math.hypot(xi[0], xi[1], xi[2]) || F.R;
      const minR = gargFloor(F, xi);
      if (d >= minR) return X;
      const k = minR / d;
      return toGlobal(F, { xi: [xi[0] * k, xi[1] * k, xi[2] * k], w: [0, 0, 0], landed: true }).X;
    }
    // (not below the surface: a metre above its ground — the figure, its relief where known —, its sphere else)
    const r = sub3(X, ref!.C);
    const l = Math.hypot(...r);
    // (and into the near sea's water, down to its bed — PLAN-MER-PROCHE-AAA MP4)
    let g = 1;
    if (l < ref!.R * 1.01 && w.ours && solidBody(ref!.id)) g = cameraFloor(ref!.id, toBodyFixed(ref!.id, X, t));
    // (a giant of ours: no ground — its clouds' decks under its 1 bar level: the floor a hundredth of its radius under its
    // ellipsoid, ~700 km — PLAN-PLANETES-AAA P11 D2)
    if (w.ours && solarBody(ref!.id)?.surface === "gas") {
      const h = altitudeOver(ref!.id, X, t) / mR + 0.01 * ref!.R;
      return h < 0 ? lin(ref!.C, 1, r, (l - h) / l) : X;
    }
    const m = ref!.R + g / mR;
    return l < m ? lin(ref!.C, 1, r, m / l) : X;
  };
  if (mode === "free") {
    // near the ground (under a fiftieth of the radius: the Earth's 130 km, the Moon's 35), carried by
    // it — turning with the world, the view with it —, as one standing there; higher, by its centre
    // (fixed: its height from where it is fixed — the camera's last place is a frame behind the world)
    const hr = (Math.hypot(...(R.fixed ?? rel)) - ref.R) / ref.R;
    const low = hr < (R.fixed ? 0.03 : 0.02);
    if (low && !R.fixed) (R.fixed = this.rigFix(ref.id, w.ours, w.X, tNow)), (R.look = null);
    else if (!low && R.fixed) (R.fixed = null), (R.off = rel), (R.look = null);
  }
  if (R.fixed && (mode === "tripod" || mode === "free")) {
    // (above the ground once its relief is known — the Earth's comes with its maps: set down before,
    // the tripod stood on the sea-level sphere, inside the mountains)
    if (gargSolid) {
      R.fixed = clampGargFixed(R.fixed, t);
    } else {
      const P = this.rigUnfix(ref.id, w.ours, R.fixed, t);
      const F = P && floor(P.X);
      if (P && F !== P.X) R.fixed = this.rigFix(ref.id, w.ours, F!, t) ?? R.fixed;
    }
    // (a tripod: held at its height over the ground — 1.7 m, or where the up and down keys took it —, as the
    // ground under it comes with its maps or as it walks over a hill or into a valley: set down before the
    // relief was known, it stood hundreds of metres over it, its keys as fast as that height)
    const G = mode === "tripod" && R.fixed ? this.rigUnfix(ref.id, w.ours, R.fixed, t) : null;
    if (G && w.ours && solidBody(ref.id)) {
      const r = sub3(G.X, ref.C);
      const l = Math.hypot(...r);
      const ground = ref.R + groundAboveSphere(ref.id, toBodyFixed(ref.id, G.X, t)) / mR;
      const hm = (l - ground) * mR;
      if (move[2]) R.standH = Math.max(hm, 1);
      else if (hm < 2e4) {
        const want = R.standH ?? 1.7;
        if (Math.abs(hm - want) > 0.3) R.fixed = this.rigFix(ref.id, w.ours, lin(ref.C, 1, r, (ground + want / mR) / l), t) ?? R.fixed;
      }
    }
    // (a tripod in a town or by a craft parked: stood clear of the buildings, the trees, the hulls — set by its
    // coordinates it stood inside one, a multiple exposure's frames of walls —; read again when the scenery near it
    // comes in, the tripod moves, or a while has passed (a craft lands, takes off))
    // (a person's tripod only: one raised over the roofs — by the keys or the scene — stands where it was put)
    if (mode === "tripod" && w.ours && ref.id === "earth" && R.fixed && (R.standH ?? 1.7) < 3) {
      const C = sceneryContact();
      const crafts = parkedNear(R.fixed, t, mR);
      const stamp = `${R.fixed.join()}|${crafts.length}`;
      if (R.clearOf !== C || R.clearAt !== stamp) {
        const hStand = R.standH ?? 1.7;
        const q = R.fixed.map((x) => x * mR) as Vec3;
        const up = unitV(q);
        const feet = lin(q, 1, up, -hStand);
        const onGround = (p: Vec3): Vec3 => {
          const u = unitV(p);
          return lin(u, ref.R * mR + groundAboveSphere(ref.id, lin(u, ref.R, u, 0)), u, 0);
        };
        const free = (p: Vec3) =>
          !(C?.at(p, 0.3, 1.8, 0.4).blocked ?? false) &&
          crafts.every((c) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > CRAFT_CLEAR_M);
        const F = clearStand(free, feet, up, onGround);
        if (F && F !== feet) R.fixed = lin(F, 1 / mR, unitV(F), hStand / mR);
        R.clearOf = C;
        R.clearAt = `${R.fixed.join()}|${crafts.length}`;
      }
    }
  }
  // (the same time, no key, nothing changed since the last placement: the camera is where it would be
  // put again — not rewritten, the round trip's last bits would move it each frame, and a paused image
  // would never refine)
  const stamp = () =>
    [
      t,
      key,
      R.az,
      R.el,
      R.alt,
      R.yawOff,
      R.pitchOff,
      R.northUp,
      R.siderealMount,
      R.star ? R.star.join() : "",
      ...R.off,
      ...(R.fixed ?? []),
      s.lookAt,
      this.poseKey(),
      s.velR,
      s.velT,
      R.turn?.t ?? 1,
    ].join();
  // (not while a turn runs: its own progress is in the stamp — skipped, a still scene's turn never went on, the view
  // left on the aim before: a multiple exposure's close frames aimed where the last one was)
  if (!R.turn && step.every((x) => x === 0) && !move.some((x) => x !== 0) && !R.push.some((x) => x !== 0) && R.stamp === stamp())
    return true;
  if (mode === "orbit") {
    // around: the keys too — forwards / back the distance, sideways and up / down about it
    const k = 1 - Math.exp(-dt / 0.12);
    for (let i = 0; i < 3; i++) R.push[i] = R.push[i]! + (move[i]! * (i === 0 && fast ? 3 : 1) - R.push[i]!) * k;
    if (!move.some((x) => x !== 0) && Math.hypot(...R.push) < 1e-3) R.push = [0, 0, 0];
    R.alt = clamp(R.alt * Math.exp(-R.push[0]! * dt), 1 / mR, 1e6);
    R.az -= R.push[1]! * 40 * dt;
    R.el = clamp(R.el + R.push[2]! * 40 * dt, -89, 89);
    const d = ref.R + R.alt;
    const a = (R.az * Math.PI) / 180,
      e = (R.el * Math.PI) / 180;
    const X = lin(ref.C, 1, [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)], d);
    const fwd = unitV(sub3(ref.C, X));
    const upRef: Vec3 = Math.abs(fwd[2]) > 0.98 ? [0, 1, 0] : [0, 0, 1];
    this.rigPlace(w.ours, X, fwd, unitV(sub3(upRef, lin(fwd, dot3(upRef, fwd), fwd, 0))), ref.V);
  } else if (mode === "tripod" || (mode === "free" && R.fixed)) {
    if (Math.hypot(...step) > 0 && R.fixed) {
      if (gargSolid) {
        // Move directly in body-fixed frame F (zero 2 026 M roundtrip cancellation, exact 1.5 m terrain floor!)
        const F = planetFrame(ref.id as "miller" | "mann" | "edmunds", t, s.spin, s.massSolar);
        const cx = F.C[0] - F.H[0],
          cy = F.C[1] - F.H[1];
        const ws = Math.hypot(cx, cy) || 1;
        const dx = F.S[0] * ((step[0] * cx + step[1] * cy) / ws);
        const dy = F.S[1] * ((-step[0] * cy + step[1] * cx) / ws);
        const dz = F.S[2] * step[2];
        R.fixed = clampGargFixed([R.fixed[0] + dx, R.fixed[1] + dy, R.fixed[2] + dz], t);
      } else {
        // (moved: from where the tripod stands now on the body)
        const P0 = this.rigUnfix(ref.id, w.ours, R.fixed, t);
        R.fixed = this.rigFix(ref.id, w.ours, floor(lin(P0?.X ?? w.X, 1, step, 1)), t);
      }
    }
    const P = R.fixed ? this.rigUnfix(ref.id, w.ours, R.fixed, t) : null;
    const X = P?.X ?? floor(lin(ref.C, 1, R.off, 1));
    const V = P?.V ?? ref.V;
    if (!s.lookAt && R.fixed) {
      // the view free: fixed on the ground, turning with it (the sky wheels overhead — a time-lapse's
      // camera); turned by the user, fixed again as it is then.
      // When the telescope is open with sidereal mount enabled, compensate the world's rotation continuously!
      const now = [s.yaw, s.pitch, s.roll].join();
      const siderealLock = s.telescope && R.siderealMount;
      if (siderealLock && !R.star && w.ours) {
        // Auto-capture current sky look direction into the sidereal drive so the sky never drifts on open
        R.star = [...w.fwd];
        R.lookKey = "";
      }
      // Outside motorized telescope mode, manual camera rotation releases the legacy tripod star lock
      if (!siderealLock && R.star && R.lookKey && R.lookKey !== now) R.star = null;
      if (R.star && w.ours) {
        const zen = figureUp(ref.id, X, t);
        // (where it is seen: aberrated by the view's own motion — the Earth's — 20″ off its catalogue's place)
        const f = refracted(ref.id, aberrateRep(R.star, V), zen);
        const refUp = R.northUp ? eclOf([0, 0, 1]) : zen;
        let u = sub3(refUp, lin(f, dot3(refUp, f), f, 0));
        if (Math.hypot(...u) < 1e-6) u = sub3(w.up, lin(f, dot3(w.up, f), f, 0));
        this.rigPlace(w.ours, X, f, unitV(u), V);
        R.look = null;
        R.lookKey = [s.yaw, s.pitch, s.roll].join();
        R.stamp = stamp();
        return true;
      }
      // (the look as it is now — placed for now, read on the ground then: read at the frame's end, it lost a
      // frame of the world's turning at each turn by the user, the view held on the stars at a high warp)
      const dir = (v: Vec3) => this.rigFix(ref.id, w.ours, lin(w.X, 1, v, ref.R), tNow);
      if (!R.look || R.lookKey !== now) {
        const o = this.rigFix(ref.id, w.ours, w.X, tNow),
          f = dir(w.fwd),
          u = dir(w.up);
        R.look = o && f && u ? { f: sub3(f, o), u: sub3(u, o) } : null;
      }
      const o = R.look && this.rigUnfix(ref.id, w.ours, R.fixed, t);
      const back = (q: Vec3) => this.rigUnfix(ref.id, w.ours, lin(R.fixed!, 1, q, 1), t)?.X;
      const fX = R.look && back(R.look.f),
        uX = R.look && back(R.look.u);
      if (o && fX && uX) this.rigPlace(w.ours, X, unitV(sub3(fX, o.X)), unitV(sub3(uX, o.X)), V);
      else this.rigPlace(w.ours, X, w.fwd, w.up, V);
      R.lookKey = [s.yaw, s.pitch, s.roll].join();
      R.stamp = stamp();
      if (move.some((x) => x !== 0)) this.activity = performance.now();
      return true;
    }
    if (mode === "free") {
      // (locked on the target: the tracking aims it)
      this.rigPlace(w.ours, X, w.fwd, w.up, V);
      R.stamp = stamp();
      if (move.some((x) => x !== 0)) this.activity = performance.now();
      return true;
    }
    // aiming at the target (its centre; the hole: its place), local vertical or Celestial North up (equatorial mount), then offsets
    // (on our side, where it is seen — as the frame draws it: where its light now arriving left it, aberrated by the
    // view's own motion, the Earth's 30 km/s among it; its place of now was 20″ and more off, half a telescope's field)
    const T = w.ours ? (solarBody(s.target) ? seenFrom(s.target, t, X).pos : ourTarget(s, s.target, t).pos) : bodyCentre(s, s.target, t);
    const zen = w.ours && isOurBody(ref.id) ? figureUp(ref.id, X, t) : unitV(sub3(X, ref.C));
    const up0 = R.northUp && w.ours ? eclOf([0, 0, 1]) : zen;
    let fwd = w.ours ? refracted(ref.id, aberrateRep(unitV(sub3(T, X)), V), zen) : unitV(sub3(T, X));
    if (Math.abs(dot3(fwd, up0)) > 0.999) fwd = unitV(cross(up0, [0, 0, 1]));
    const east = unitV(cross(fwd, up0));
    const yo = (R.yawOff * Math.PI) / 180,
      po = (R.pitchOff * Math.PI) / 180;
    let f2 = lin(fwd, Math.cos(yo), east, -Math.sin(yo));
    let u2 = sub3(up0, lin(f2, dot3(up0, f2), f2, 0));
    if (Math.hypot(...u2) < 1e-6) u2 = sub3(zen, lin(f2, dot3(zen, f2), f2, 0));
    u2 = unitV(u2);
    f2 = unitV(lin(f2, Math.cos(po), u2, Math.sin(po)));
    let u3 = sub3(up0, lin(f2, dot3(up0, f2), f2, 0));
    if (Math.hypot(...u3) < 1e-6) u3 = sub3(zen, lin(f2, dot3(zen, f2), f2, 0));
    this.rigPlace(w.ours, X, f2, unitV(u3), V);
  } else {
    // following the target, or free (carried by the nearest body): the keys move the camera (its offset
    // kept from frame to frame — not re-read from the camera, placed where the body was a frame ago)
    R.off = sub3(floor(lin(ref.C, 1, lin(R.off, 1, step, 1), 1)), ref.C);
    const X = lin(ref.C, 1, R.off, 1);
    if (s.telescope && !s.lookAt && R.star && w.ours) {
      const f = aberrateRep(R.star, ref.V);
      const refUp = R.northUp ? eclOf([0, 0, 1]) : w.up;
      let u = sub3(refUp, lin(f, dot3(refUp, f), f, 0));
      if (Math.hypot(...u) < 1e-6) u = sub3(w.up, lin(f, dot3(w.up, f), f, 0));
      this.rigPlace(w.ours, X, f, unitV(u), ref.V);
      R.lookKey = [s.yaw, s.pitch, s.roll].join();
    } else {
      this.rigPlace(w.ours, X, w.fwd, w.up, ref.V);
    }
  }
  R.stamp = stamp();
  if (move.some((x) => x !== 0)) this.activity = performance.now();
  return true;
}

/** The ground's height above a world's sphere under the camera [m] (known: our solid worlds' and Gargantua's solid planets'). */
function reliefUnder(this: CameraController, ref: { id: Body; C: Vec3; R: number }, w: { ours: boolean; X: Vec3 }, t: number) {
  if (Math.hypot(...sub3(w.X, ref.C)) > 1.01 * ref.R) return 0;
  if (w.ours) return solidBody(ref.id) ? groundAboveSphere(ref.id, toBodyFixed(ref.id, w.X, t)) : 0;
  if (!["miller", "mann", "edmunds"].includes(ref.id)) return 0;
  const F = planetFrame(ref.id, t, this.s.spin, this.s.massSolar);
  const xi = toLocal(F, w.X, F.V).xi;
  return (groundR(F, xi) - F.R) * F.mPerM;
}

/** A place on a body's own (turning) axes: ours — its body-fixed axes [M]; Gargantua's planets — their frame's ξ. */
function rigFix(this: CameraController, id: Body, ours: boolean, X: Vec3, t: number): Vec3 | null {
  const s = this.s;
  if (ours) return isOurBody(id) ? toBodyFixed(id, X, t) : null;
  if (!["miller", "mann", "edmunds"].includes(id)) return null;
  const F = planetFrame(id, t, s.spin, s.massSolar);
  return toLocal(F, X, F.V).xi;
}

function rigUnfix(this: CameraController, id: Body, ours: boolean, q: Vec3, t: number): { X: Vec3; V: Vec3 } | null {
  const s = this.s;
  if (ours) {
    const X = fromBodyFixed(id, q, t);
    return { X, V: groundVelocity(id, X, t) };
  }
  if (!["miller", "mann", "edmunds"].includes(id)) return null;
  const F = planetFrame(id, t, s.spin, s.massSolar);
  return toGlobal(F, { xi: q, w: [0, 0, 0], landed: true });
}

/**
 * The view held on a world's ground — a tripod, the free camera carried by the ground —, for a jump of the clock: its
 * place and its look on the world's own axes now, and how to put it back there at another time (the world moved on
 * its orbit and turned: a tripod left where the world was stood a day's travel off it, adrift). Null: not on a ground.
 */
function groundHold(this: CameraController): ((t1: number) => void) | null {
  const w = this.rigWorld();
  if (!w) return null;
  const t0 = this.viewTime();
  const solid = (b: Body) => (w.ours ? solidBody(b) && !isCraft(b) && b !== "iss" : ["miller", "mann", "edmunds"].includes(b));
  const ref = this.rigNearest(w.ours, w.X, t0, solid);
  if (!ref || (Math.hypot(...sub3(w.X, ref.C)) - ref.R) / ref.R > 0.03) return null;
  const q = this.rigFix(ref.id, w.ours, w.X, t0);
  const qf = this.rigFix(ref.id, w.ours, lin(w.X, 1, w.fwd, ref.R * 1e-6), t0);
  const qu = this.rigFix(ref.id, w.ours, lin(w.X, 1, w.up, ref.R * 1e-6), t0);
  if (!q || !qf || !qu) return null;
  return (t1) => {
    const P = this.rigUnfix(ref.id, w.ours, q, t1),
      F = this.rigUnfix(ref.id, w.ours, qf, t1),
      U = this.rigUnfix(ref.id, w.ours, qu, t1);
    if (!P || !F || !U) return;
    this.rig.cut = true;
    this.rigPlace(w.ours, P.X, unitV(sub3(F.X, P.X)), unitV(sub3(U.X, P.X)), P.V);
    // (fixed again from there at the next frame, on the new clock)
    this.rig.key = "";
    this.rig.lookKey = "";
  };
}

/** What carries the camera (the rig's body) and its height above it [M], for the panel. */
function rigStatus(this: CameraController): { body: Body; h: number } | null {
  const R = this.rig;
  if (!R.on || !R.ref) return null;
  const w = this.rigWorld();
  const b = w && this.rigBody(R.ref, w.ours, this.nowTime());
  return w && b
    ? {
        body: b.id,
        h: w.ours && isOurBody(b.id) ? altitudeOver(b.id, w.X, this.nowTime()) / M_METRES : Math.hypot(...sub3(w.X, b.C)) - b.R,
      }
    : null;
}

/** The camera's distance [M] to the nearest surface of a body of its universe (planets, moons, stars). */
function surfaceDistance(this: CameraController): number {
  const s = this.s,
    cam = cameraFrame(s),
    t = this.nowTime();
  const ours = onOurSide(s, cam);
  let d = Infinity;
  for (const b of availableBodies(s, cam)) {
    if (b === "hole" || b === "barycentre" || b === "wormhole" || isOurs(b) !== ours) continue;
    const r = bodyDistance(s, cam, b, t) - bodyRadius(s, b);
    if (r < d) d = r;
  }
  return d;
}

/** The massive body nearest a point at time t (what a predicted path ran into). */
function nearestBody(this: CameraController, X: Vec3, t: number): Body | undefined {
  const cam = cameraFrame(this.s);
  let best: Body | undefined;
  let bd = Infinity;
  for (const b of availableBodies(this.s, cam)) {
    if (b === "hole" || b === "barycentre" || !(bodyMass(this.s, b) > 0)) continue;
    const d = Math.hypot(...sub3(X, bodyCentre(this.s, b, t))) / bodyRadius(this.s, b);
    if (d < bd) (bd = d), (best = b);
  }
  return best;
}

/**
 * Feed-forward for following a moving goal velocity (the orbit around a planet): its rate of change
 * minus what gravity alone does to the ship, so the pilot keeps on it without lagging behind (its
 * proportional correction, over ~1 s, would leave the ship sinking by a few % of the orbital speed —
 * the goal is a free orbit only to ~10 %: the metric's lengths, the relativistic velocity sum).
 */
function followFF(this: CameraController, cam: ReturnType<typeof cameraFrame>, beta: Vec3): Vec3 {
  const U = toU(beta);
  const tau = this.properTime;
  const p = this.prevWant;
  this.prevWant = { U, tau, body: this.s.target };
  if (!p || p.body !== this.s.target || !(tau > p.tau) || tau - p.tau > 2) return [0, 0, 0];
  const ff = sub3(lin(sub3(U, p.U), 1 / (tau - p.tau), U, 0), this.freeFallAccel(cam));
  // (a jump of the goal — a phase change — is left to the proportional part; what the engine can
  // give otherwise, up to its full thrust — near a planet, holding against its pull)
  const thr = this.thrustMax();
  const l = Math.hypot(...ff);
  if (l > 3 * thr) return [0, 0, 0];
  return l > thr ? lin(ff, thr / l, ff, 0) : ff;
}

/** Puts these methods on the controller's prototype (controls.ts, once). */
export function installRig(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    rigOrbits,
    rigWorld,
    rigBody,
    rigNearest,
    rigPlace,
    rigStep,
    sceneCut,
    reliefUnder,
    rigFix,
    rigUnfix,
    rigStatus,
    groundHold,
    surfaceDistance,
    nearestBody,
    followFF,
    cameraBodyPos,
  });
}

/**
 * The camera's place on one of Gargantua's solid worlds (Miller, Mann, Edmunds), body-fixed [m], as the controller holds it — the
 * walker's, the craft's local state landed or low (`local`), the free camera's or the tripod's ground place (`rig.fixed`) —; null
 * elsewhere. The renderer's ground patch takes it as is: rebuilt from the map's coordinates, 2 026 M from the hole, its last
 * bits are centimetres (1476.625 × 10⁸ m a unit) — the ground shook under a low eye (14 Dec 2026, `feat/edmunds-flora-aaa`
 * fae1b2279, never merged; seen again by Sam in « This is Edmunds », 21 Dec 2026).
 */
function cameraBodyPos(this: CameraController): { body: string; qM: Vec3 } | null {
  if (this.character.active) return this.character.cameraBodyPos();
  const vc = this.viewController();
  if (vc.piloting && vc.local) {
    const { F, L } = vc.local;
    return { body: F.id, qM: [L.xi[0] * F.mPerM, L.xi[1] * F.mPerM, L.xi[2] * F.mPerM] };
  }
  if (!vc.piloting && vc.rig.on && vc.rig.fixed && vc.rig.ref && ["miller", "mann", "edmunds"].includes(vc.rig.ref)) {
    const mPerM = 1476.625 * vc.s.massSolar;
    const q = vc.rig.fixed;
    return { body: vc.rig.ref, qM: [q[0] * mPerM, q[1] * mPerM, q[2] * mPerM] };
  }
  return null;
}
