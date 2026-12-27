// The CameraController — the camera on any craft (docs/PLAN-CAMERA-AAA.md CAM8): the target a craft — the fleet's,
// the station, another player's, an airliner of the traffic, a ship at sea, a wingman —, the view about it as the
// panel's tiles choose (settings.subjectView):
// - "around": the rig's orbit about it (controller/rig.ts — nothing here);
// - "chase":  behind it and a little above, on its own axes, lagging its turns as a chase car's camera does;
// - "aboard": at its eye — the cockpit, the bridge —, looking along its nose (the drag turns the head);
// - "tower":  set down ahead of it — on the ground under its way, or fixed in the space it flies through —, turning to
//             follow it, set down again ahead once it is far;
// - "group":  several craft framed together — the target and `subject.group` (a formation, an interceptor beside its airliner, the
//             pilot's craft and the one it follows) —: the eye flying with them on the side the yaw and pitch choose about the target's
//             heading, as far as their spread asks for them to fill the field (PLAN-GUERRE-AAA: the films' two-shots), its place eased.
// The craft's place, velocity and axes asked of the targeting (craftSubjects, the fleet, the station's tracker).
// (Its methods: installed on the controller's prototype — `this` the controller.)
import { airportState, airportStep } from "../controller/airportview";
import { setHomePose } from "../camera";
import { timeRate } from "../clock";
import { lookQ, qAxes, qSlerp } from "../cine/follow";
import type { V3 } from "../cine/rig";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import type { Vec3 } from "../physics";
import type { Settings } from "../settings";
import { issAxes } from "../system/iss";
import { issCameraFrame } from "../system/iss-cameras";
import { isProbe, PROBES } from "../system/probes";
import { solarBody } from "../system/solar";
import { bodyFixedOf, fromBodyFixed, groundAboveSphere, groundRelief, toBodyFixed } from "../system/our-surface";
import { craftRadius, craftSubjects, isCraft, isCraftLike, isSubject, ourTarget, type Body } from "../targeting";
import { C_MPS, M_METRES } from "../units";

declare module "../controls" {
  interface CameraController {
    subjectStep: typeof subjectStep;
    subjectLook: typeof subjectLook;
    subjectActive: typeof subjectActive;
  }
}

/** A craft as the camera follows it: place [M], velocity [c], axes (left, up, nose — home), its length [m]. */
export interface SubjectPose {
  X: Vec3;
  V: Vec3;
  ax: [Vec3, Vec3, Vec3];
  length: number;
  kind: "air" | "sea" | "space";
  /** framed by the views about it as at least this long [m] (default 5) */
  minLength?: number;
  /** its own camera (a drone's gimbal — PLAN-DRONE-AAA D2): the aboard view looks through it, with its field */
  eye?: { ax: [Vec3, Vec3, Vec3]; vfov: number; aspect: number };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const comb = (X: Vec3, ax: [Vec3, Vec3, Vec3], o: [number, number, number]): Vec3 =>
  [0, 1, 2].map((k) => X[k]! + (ax[0][k]! * o[0] + ax[1][k]! * o[1] + ax[2][k]! * o[2]) / M_METRES) as Vec3;

/** The craft's pose at t, whatever kind it is; null: none known (or not a craft). */
export function subjectPose(s: Settings, b: Body, t: number): SubjectPose | null {
  if (isSubject(b)) {
    const st = craftSubjects.state(b, t);
    if (!st) return null;
    return {
      X: st.pos,
      V: st.vel,
      ax: st.ax,
      length: st.length,
      kind: String(b).startsWith("ais:") ? "sea" : "air",
      minLength: st.minLength,
      eye: st.eye,
    };
  }
  if (isCraft(b)) {
    const p = fleet.pose(b, t);
    if (!p) return null;
    return {
      X: p.X,
      V: p.V,
      ax: p.ax,
      length: 2 * craftRadius(b),
      kind: b === "f35" || b === "a320" || b === "h145" || b === "ec130" ? "air" : "space",
    };
  }
  if (!isCraftLike(b)) return null;
  // (the station, another player's craft: its place and velocity; its axes along its motion about the Earth)
  const T = ourTarget(s, b, t);
  if (b === "iss") {
    const [x, y, z] = issAxes(T.pos, T.vel, t);
    // (the station's x ahead, z to the nadir: as a craft's left, up, nose)
    return { X: T.pos, V: T.vel, ax: [[-y[0], -y[1], -y[2]], [-z[0], -z[1], -z[2]], x], length: 109, kind: "space" };
  }
  if (isProbe(b)) {
    const P = PROBES[b];
    return { X: T.pos, V: T.vel, ax: P.view(P.axes(T.pos, T.vel, t)), length: P.lengthM, kind: "space" };
  }
  const E = ourTarget(s, "earth" as Body, t);
  const up = unit(sub(T.pos, E.pos));
  let nose = sub(T.vel, E.vel);
  nose = unit(sub(nose, up.map((x) => x * (nose[0] * up[0] + nose[1] * up[1] + nose[2] * up[2])) as Vec3));
  return { X: T.pos, V: T.vel, ax: [cross(up, nose), up, nose], length: 2 * T.radius * M_METRES, kind: "space" };
}

/** A view about a craft is under way (chase, aboard, tower: this module's; around: the rig's). */
function subjectActive(this: CameraController): boolean {
  const s = this.s;
  if (this.scriptedEye) return true;
  // (the airport's movements, one after the other — controller/airportview.ts —: whatever the target; a view saved on while
  // none runs — the page reloaded — given back to « around »)
  if (s.subjectView === "airport") {
    if (airportState()) return true;
    s.subjectView = "around";
  }
  return (
    ((s.subjectView === "chase" || s.subjectView === "aboard" || s.subjectView === "tower" || s.subjectView === "group") &&
      isCraftLike(s.target)) ||
    (s.issView !== "off" && s.target === "iss")
  );
}

/** The drag's turn of the head (aboard) or of the chase about the craft [deg]. */
function subjectLook(this: CameraController, dyaw: number, dpitch: number) {
  const L = this.subject;
  L.yaw = ((((L.yaw + dyaw + 180) % 360) + 360) % 360) - 180;
  L.pitch = Math.min(80, Math.max(-80, L.pitch + dpitch));
}

/** A frame of the view about a craft; false: none (the rig, the flight… place the view). */
function subjectStep(this: CameraController, dt: number): boolean {
  // (a scripted view — controls.ts scriptedEye —: its eye as it stands at the time the frame shows, its field at once)
  if (this.scriptedEye) {
    const at = Number.isFinite(this.frameEnd)
      ? this.frameEnd
      : this.nowTime() + (this.s.animate && timeRate(this.s) > 0 ? dt * timeRate(this.s) : 0);
    const e = this.scriptedEye(at);
    if (e) {
      setHomePose(this.s, e.X, e.fwd, e.up, e.V);
      this.s.motion = "geodesic";
      this.s.fov = e.fov;
      this.fovTarget = e.fov;
      this.subject.q = null;
      this.sync();
      return true;
    }
  }
  // (the airport's view: its director places the eye — controller/airportview.ts)
  if (this.s.subjectView === "airport" && airportState()) return airportStep(this, dt);
  // (a drone's gimbal — PLAN-DRONE-AAA D2 —: its own field, kept as the tower's and the ISS cameras' are)
  const ownLens = this.s.subjectView === "aboard" && String(this.s.target).startsWith("drn:");
  if (!this.subjectActive() || (this.s.subjectView !== "tower" && !ownLens && !(this.s.issView !== "off" && this.s.target === "iss"))) {
    // (the lens given back when the tower is left)
    if (this.subject.fov0 !== null) {
      this.fovTarget = this.subject.fov0;
      this.subject.fov0 = null;
    }
    if (!this.subjectActive()) {
      this.subject.q = null;
      this.subject.tower = null;
      this.subject.towerFixed = false;
      return false;
    }
  }
  const s = this.s;
  // (placed for the time the frame shows — the simulation moves its clock on after this step, as the rig's (controller/rig.ts):
  // placed for the step's start, the view lagged the world it is drawn in by a frame's motion — the Earth's 30 km/s × a frame,
  // 290 m at ×1 over San Francisco Bay, 2.8 km at ×10: the near patch's ground and its sea mesh stood that far off the view,
  // the followed ship hidden under the sea's distance — 24 Nov 2026)
  const t = Number.isFinite(this.frameEnd) ? this.frameEnd : this.nowTime() + (s.animate && timeRate(s) > 0 ? dt * timeRate(s) : 0);
  const P = subjectPose(s, s.target, t);
  if (!P) return false;
  const L = this.subject;
  const [left, up, nose] = P.ax;
  const lenM = Math.max(P.length, P.minLength ?? 5);
  const turn = (f: Vec3, u: Vec3, yaw: number, pitch: number): { f: Vec3; u: Vec3 } => {
    // (the head turned: about the craft's up by the yaw, then about its right by the pitch)
    const a = (yaw * Math.PI) / 180,
      b = (pitch * Math.PI) / 180;
    const r = cross(f, u);
    const f1 = [0, 1, 2].map((k) => f[k]! * Math.cos(a) - r[k]! * Math.sin(a)) as Vec3;
    const f2 = [0, 1, 2].map((k) => f1[k]! * Math.cos(b) + u[k]! * Math.sin(b)) as Vec3;
    const u2 = unit(cross(cross(f2, u), f2));
    return { f: unit(f2), u: u2 };
  };
  let X: Vec3, fwd: Vec3, upV: Vec3;
  if (s.issView !== "off" && s.target === "iss") {
    // (Q6-ISS ISS4: a live stream's camera on the station — system/iss-cameras.ts —: its mount, its line of sight and the
    // picture's up on the station's axes (LVLH: x ahead, y starboard, z nadir), its field across; a drag turns the head — an
    // exploration —, the camera chosen again its native framing)
    const [x, y, z] = issAxes(P.X, P.V, t);
    const fr = issCameraFrame(s.issView);
    X = comb(P.X, [x, y, z], fr.mount);
    const onAxes = (v: Vec3): Vec3 => [0, 1, 2].map((k) => x[k]! * v[0] + y[k]! * v[1] + z[k]! * v[2]) as Vec3;
    const h = turn(onAxes(fr.look), onAxes(fr.up), L.yaw, L.pitch);
    fwd = h.f;
    upV = h.u;
    // (its field across the picture kept: the vertical one by the window's shape)
    if (L.fov0 === null) L.fov0 = s.fov;
    const aspect = typeof innerWidth === "number" && innerHeight > 0 ? innerWidth / innerHeight : 16 / 9;
    this.fovTarget = (2 * Math.atan(Math.tan((fr.fovDeg * Math.PI) / 360) / aspect) * 180) / Math.PI;
    L.q = null;
  } else if (s.subjectView === "aboard" && P.eye) {
    // (a drone's gimbal — PLAN-DRONE-AAA D2, Sam's S8/S9/S11 —: the eye at the camera under its body, looking along the camera's
    // line of sight with the picture's up; the drag turns the head about it (free look), a view chosen again gives it back; the
    // field the drone's — its picture's width kept, the window's shape setting the vertical —, the player's given back on leaving)
    X = comb(P.X, P.ax, [0, -0.08, 0.1]);
    const h = turn(P.eye.ax[2], P.eye.ax[1], L.yaw, L.pitch);
    fwd = h.f;
    upV = h.u;
    if (L.fov0 === null) L.fov0 = s.fov;
    const aspect = typeof innerWidth === "number" && innerHeight > 0 ? innerWidth / innerHeight : 16 / 9;
    const halfW = Math.atan(Math.tan((P.eye.vfov * Math.PI) / 360) * P.eye.aspect);
    this.fovTarget = (2 * Math.atan(Math.tan(halfW) / aspect) * 180) / Math.PI;
    L.q = null;
  } else if (s.subjectView === "aboard") {
    // the eye: an aircraft's cockpit (ahead, a little up), a ship's bridge (aft of the middle, high), a spacecraft's nose
    const eye: [number, number, number] =
      P.kind === "sea"
        ? [0, 0.09 * lenM + 6, -0.18 * lenM]
        : P.kind === "air"
          ? [0, 0.04 * lenM + 0.6, 0.42 * lenM]
          : [0, 0.12 * lenM, 0.55 * lenM];
    X = comb(P.X, P.ax, eye);
    const h = turn(nose, up, L.yaw, L.pitch);
    fwd = h.f;
    upV = h.u;
    L.q = null;
  } else if (s.subjectView === "group") {
    // the group: their centre (each one's place), their spread [m] — the farthest from it, its own half length beyond —, the eye on the
    // side chosen (the yaw and pitch about the target's nose and up: 0, 0 behind it, 90 its right…), as far as fills nine tenths of the
    // field's height at the lens's own field (`zoom` farther), never nearer than five of the target's lengths; flying with them (their
    // mean velocity), its place eased over half a second — a member joining or leaving no jump
    const all = [P, ...L.group.filter((id) => id !== s.target).map((id) => subjectPose(s, id as Body, t))].filter(
      (x): x is SubjectPose => !!x,
    );
    const C = all.reduce((a, q) => a.map((x, i) => x + q.X[i]! / all.length) as Vec3, [0, 0, 0] as Vec3);
    const V = all.reduce((a, q) => a.map((x, i) => x + q.V[i]! / all.length) as Vec3, [0, 0, 0] as Vec3);
    const spread = Math.max(...all.map((q) => len(sub(q.X, C)) * M_METRES + 0.5 * Math.max(q.length, 5)));
    const h = turn(nose, up, L.yaw, L.pitch);
    // (the distance their picture needs at the lens's field once drawn in — the narrower of the field now and the one it goes to —:
    // a push-in grows them, as a lens drawn in does, rather than the eye backing off as it closes; each craft's offset from the
    // middle on the eye's own axes — its side within 80 % of the half width, its height of the half height, its half length
    // beyond —, the sides by the screen's shape: a flight spread wide fills the wide frame)
    const fovNow = Math.min(s.fov || 45, this.fovTarget || s.fov || 45);
    const tv = Math.tan((fovNow * Math.PI) / 360);
    const th = tv * (typeof innerWidth === "number" && innerHeight > 0 ? innerWidth / innerHeight : 16 / 9);
    const right = unit(cross(h.f, h.u));
    let need = 0;
    for (const q of all) {
      const o = sub(q.X, C).map((x) => x * M_METRES) as Vec3;
      const m = 0.5 * Math.max(q.length, 5);
      const f = o[0] * h.f[0] + o[1] * h.f[1] + o[2] * h.f[2];
      const r = Math.abs(o[0] * right[0] + o[1] * right[1] + o[2] * right[2]) + m;
      const u = Math.abs(o[0] * h.u[0] + o[1] * h.u[1] + o[2] * h.u[2]) + m;
      need = Math.max(need, -f + r / (0.8 * th), -f + u / (0.8 * tv));
    }
    const dist = Math.max(need * L.zoom, 5 * lenM);
    const want = [0, 1, 2].map((i) => C[i]! - (h.f[i]! * dist) / M_METRES) as Vec3;
    const k = 1 - Math.exp(-dt / 0.5);
    // (eased about the group's own motion: carried with it, then pulled towards the place wanted)
    const prev = L.gX ? ([0, 1, 2].map((i) => L.gX![i]! + V[i]! * dt * timeRate(s)) as Vec3) : want;
    X = L.gX && len(sub(prev, want)) * M_METRES < 4 * dist ? ([0, 1, 2].map((i) => prev[i]! + (want[i]! - prev[i]!) * k) as Vec3) : want;
    if (P.kind !== "space") X = aboveEarthGround(X, t, 3);
    L.gX = X;
    // (what the group framed: how many found, their spread and the eye's distance [m] — the films' checks read it)
    L.gInfo = { n: all.length, spread: Math.round(spread), dist: Math.round(dist) };
    fwd = unit(sub(C, X));
    upV = unit(cross(cross(fwd, up), fwd));
    L.q = null;
    void left;
  } else if (s.subjectView === "chase") {
    // behind and above on the craft's axes — its turns followed with a lag (a quarter second), the drag swinging round
    const k = 1 - Math.exp(-dt / 0.28);
    const qc = lookQ(nose as V3, up as V3);
    L.q = L.q ? qSlerp(L.q, qc, k) : qc;
    const [lx, ly, lz] = qAxes(L.q) as [Vec3, Vec3, Vec3];
    const back = 2.4 * lenM * L.zoom,
      high = 0.5 * lenM * L.zoom;
    const h = turn(lz, ly, L.yaw, L.pitch);
    X = [0, 1, 2].map((i) => P.X[i]! + (-h.f[i]! * back + ly[i]! * high) / M_METRES) as Vec3;
    // (never under the ground there: a ship on a lagoon at a hill's foot, a low aircraft by a slope — 25 Nov 2026, San Francisco
    // Bay with the relief's fine tiles missing: the view 17 m over Brisbane Lagoon stood under the coarse relief drawn there, the
    // town's ground and houses seen from beneath, hanging upside down in the sky)
    if (P.kind !== "space") X = aboveEarthGround(X, t, 2.5);
    // (looking a little ahead of it: its way, not its tail)
    const aim = comb(P.X, P.ax, [0, 0, 0.6 * lenM]);
    fwd = unit(sub(aim, X));
    upV = unit(cross(cross(fwd, ly), fwd));
    void lx;
    void left;
  } else {
    // the tower: set down ahead of its way — on the ground under it (air, sea), fixed beside its way in space —, again
    // when it is past and far
    const T0 = L.tower;
    const far = T0 ? len(sub(this.towerPlace(T0, t), P.X)) * M_METRES : Infinity;
    // (a tripod set by hand — a film's — stays where it stands)
    if (!T0 || (!L.towerFixed && far > Math.max(25 * lenM, 1500) && dotV(sub(P.X, this.towerPlace(T0, t)), nose) > 0))
      L.tower = this.towerSet(P, t);
    X = this.towerPlace(L.tower!, t);
    fwd = unit(sub(P.X, X));
    // (the lens drawn in on it: its length two fifths of the field broadside — from ahead of its way it is mostly seen
    // nose on, shorter by far: a fifth left it a speck —, 2° … 60°)
    const dist = len(sub(P.X, X)) * M_METRES;
    if (L.fov0 === null) L.fov0 = s.fov;
    this.fovTarget = Math.min(60, Math.max(2, (2 * Math.atan((1.25 * lenM) / Math.max(dist, 1)) * 180) / Math.PI));
    const zen = L.tower!.body ? unit(sub(X, ourTarget(s, L.tower!.body as Body, t).pos)) : up;
    upV = unit(cross(cross(fwd, zen), fwd));
    L.q = null;
  }
  setHomePose(s, X, fwd, upV, P.V);
  s.motion = "geodesic";
  this.sync();
  return true;
}

const dotV = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A home-frame point X [M] raised, along the Earth's vertical, to `margin` [m] over its ground there (its relief where known — the
 *  same ground the craft stands on, groundAboveSphere), if under it; itself otherwise, and far from the ground (over 20 km up). */
export function aboveEarthGround(X: Vec3, t: number, margin: number): Vec3 {
  const q = toBodyFixed("earth", X, t);
  const R = len(q);
  const R0 = solarBody("earth")!.radius;
  if ((R - R0) * M_METRES > 20_000) return X;
  const u = unit(q);
  const g = groundAboveSphere("earth", [u[0] * R0, u[1] * R0, u[2] * R0]);
  const rMin = R0 + (g + margin) / M_METRES;
  if (R >= rMin) return X;
  return fromBodyFixed("earth", [u[0] * rMin, u[1] * rMin, u[2] * rMin], t);
}

export function installSubjectCam(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { subjectStep, subjectLook, subjectActive, towerSet, towerPlace });
}

/** A tower: a point on a body's ground (body-fixed [M]), or in space — set at t0 at X0 [M], moving at V [c]: with the
 *  craft, a little slower, so it flies by it (a fly-by of a few seconds), not left behind at its 7 km/s. */
export interface Tower {
  body: string | null;
  q: Vec3;
  /** set at a place by hand (a film's tripod): its latitude, longitude [°, WGS84] and height over the ground [m] — its place followed
   *  as the ground's finer tiles come in (set on the coarse relief, a tripod ended under a ridge's finer one: its frames black) */
  ground?: { lat: number; lon: number; h: number };
  t0?: number;
  V?: Vec3;
}

declare module "../controls" {
  interface CameraController {
    towerSet: typeof towerSet;
    towerPlace: typeof towerPlace;
  }
}

/** Where the tower goes: ahead of the craft's way and to its side — on the Earth's ground under it (2 m up) for one
 *  flying or sailing low, else a fixed point in the space it crosses (carried with its world's centre). */
function towerSet(this: CameraController, P: SubjectPose, t: number): Tower {
  const lenM = Math.max(P.length, 5);
  const ahead = Math.min(4000, Math.max(250, 30 * lenM)),
    side = 0.25 * ahead;
  const at = comb(P.X, P.ax, [side, 0, ahead]);
  if (P.kind !== "space") {
    const q = toBodyFixed("earth", at, t);
    const u = unit(q);
    const R = len(q);
    // (on the ground there — its figure and relief, the WGS84 ellipsoid's, over the body's sphere — and a man's height up)
    const R0 = solarBody("earth")!.radius;
    const g = groundAboveSphere("earth", [u[0] * R0, u[1] * R0, u[2] * R0]);
    const r = Math.min(R, R0 + (g + 2) / M_METRES);
    return { body: "earth", q: [u[0] * r, u[1] * r, u[2] * r] };
  }
  // (in space: moving with it, slower by the way ahead over six seconds — it comes up, passes, draws away)
  const slow = ahead / 6 / C_MPS;
  return { body: null, q: at, t0: t, V: [0, 1, 2].map((k) => P.V[k]! - P.ax[2][k]! * slow) as Vec3 };
}

/** The tower's place at t (home frame). */
function towerPlace(this: CameraController, T: Tower, t: number): Vec3 {
  if (T.body && T.ground) {
    const G = T.ground;
    T.q = bodyFixedOf(T.body, G.lat, G.lon, groundRelief(T.body, bodyFixedOf(T.body, G.lat, G.lon, 0)) + G.h);
  }
  if (T.body) return fromBodyFixed(T.body, T.q, t);
  const dt = t - (T.t0 ?? t),
    V = T.V ?? [0, 0, 0];
  return [T.q[0] + V[0] * dt, T.q[1] + V[1] * dt, T.q[2] + V[2] * dt];
}
