// The CameraController — a launch's effects (docs/PLAN-NAVETTE-HELICOPTERES.md N6c, N6d; src/launch/fx.ts: the flames, the smoke, the
// water): each frame, where the vehicle's nozzles are about its pad and how hard they burn, the count's cues, the wind there; and the
// view's place in the pad's frame, for the renderer (launch/fx-renderer.ts). Nothing here acts on the flight.
import { airAt, airPressure } from "../aero";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { type Collar, type Flame, KICK_SEEN, kickAt, LaunchFx, LC39_FLOW, vapourAt } from "../launch/fx";
import type { LaunchFxFrame } from "../launch/fx-renderer";
import { type V3, VEHICLE } from "../launch/layout";
import { leaned, VEHICLE_AXES } from "../launch/parts";
import { dirToEarth, dirToPad, type LaunchSiteId, type PadFrame, toPad } from "../launch/sites";
import { padGround } from "../launch/surface";
import { enginePower, lostOf } from "../shuttle/aborts";
import { BOOST_S } from "../shuttle/ascent";
import { PLUMES } from "../shuttle/propulsion";
import { bodyAxes, M_METRES, solarBody } from "../system/solar";
import { toBodyFixed } from "../system/our-surface";
import { ignition, place } from "./ascent";
import { padFrames, padLeanNow } from "./launchpad";
import { earthView } from "./netcraft";
import { type LaunchSource, roomLaunch } from "./padroom";
import { type PadCue, SHUTTLE_COUNT } from "../launch/sequence";

/** the effects seen from this far at most [m]: a trail stands over the horizon a hundred kilometres off */
const SEEN = 160_000;

/** The launch in progress about a pad: its effects, on their own clock (a count begun again leaves the last one's smoke where it is). */
export interface PadFx {
  site: LaunchSiteId;
  fx: LaunchFx;
  /** another player's launch (controller/padroom.ts): its slot; null: ours */
  of: number | null;
}

/** How hard the three main engines and the two boosters burn (0…1): on the pad by the count, climbing by the ascent. */
export function engineLevels(c: CameraController): number[] {
  const A = c.ascent;
  const S = fleet.stack;
  const n = c.pads.count;
  const main = A
    ? A.cut === null && S?.tank
      ? [0, 1, 2].map((k) => (lostOf(A).includes(k) ? 0 : enginePower(A, k) / 100))
      : [0, 0, 0]
    : n?.running && c.pads.on && S
      ? ignition(n.t)
      : [0, 0, 0];
  const boost = A && S?.boost != null && S.boost < BOOST_S ? Math.min(1, (BOOST_S - S.boost) / 6) : 0;
  return [...main, boost, boost];
}

const frameOf = (id: LaunchSiteId): PadFrame => padFrames().find((F) => F.site.id === id)!;

/** The frame of the pad of the launch under way, or the one stood on. */
export const launchFrame = (c: CameraController): PadFrame | null => {
  const id = c.pads.on ?? (c.ascent ? c.pads.flown : null);
  return id ? frameOf(id) : null;
};

/** The vehicle in the pad's frame: standing on its posts, else where it flies — its place, its axes (left, top, nose). */
export function launchVehicle(c: CameraController, F: PadFrame): { at: V3; ax: readonly V3[] } | null {
  if (c.pads.on) {
    const on = (l: V3): V3 =>
      [0, 1, 2].map((k) => VEHICLE_AXES[0][k]! * l[0] + VEHICLE_AXES[1][k]! * l[1] + VEHICLE_AXES[2][k]! * l[2]) as V3;
    const a = padLeanNow(c);
    const o = on(leaned([0, 0, 0], a));
    const AX: V3[] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    return { at: [VEHICLE[0] + o[0], VEHICLE[1] + o[1], VEHICLE[2] + o[2]], ax: AX.map((x) => on(leaned(x, a, true))) };
  }
  const P = c.activePoseNow();
  if (!P) return null;
  const A = bodyAxes(solarBody("earth")!, P.t);
  return {
    at: toPad(
      F,
      toBodyFixed("earth", P.X as V3, P.t).map((x) => x * M_METRES),
    ),
    ax: P.ax.map((v) =>
      dirToPad(
        F,
        [0, 1, 2].map((k) => v[0]! * A[k]![0]! + v[1]! * A[k]![1]! + v[2]! * A[k]![2]!),
      ),
    ),
  };
}

/** The launch seen and heard: ours from twenty seconds before it, else another player's under way, else ours waiting on its pad. */
export function launchSource(c: CameraController): LaunchSource | null {
  const n = c.pads.count;
  const busy = !!c.ascent || (!!n?.running && n.t > -20);
  const theirs = busy ? null : roomLaunch(c, frameOf);
  if (theirs) return theirs;
  const F = launchFrame(c);
  const V = F && (c.pads.on || c.ascent) ? launchVehicle(c, F) : null;
  if (!F || !V) return null;
  const mach = c.ascent ? (c.airFlight.last?.out.mach ?? 0) : 0;
  return { slot: null, F, standing: !!c.pads.on, t: c.ascent?.t ?? n?.t ?? null, level: engineLevels(c), at: V.at, ax: V.ax, mach };
}

/** An eye standing about the pad (Pads.eye), on the climbing craft's axes: what it looks at — the craft, or a place there. */
export function launchEye(c: CameraController): { eye: V3; aim: V3; up: V3 } | null {
  const e = c.pads.eye;
  const site = c.pads.flown;
  const V = e && site && c.ascent ? launchVehicle(c, frameOf(site)) : null;
  if (!e || !V) return null;
  const on = (p: readonly number[]): V3 => V.ax.map((a) => a[0] * p[0]! + a[1] * p[1]! + a[2] * p[2]!) as V3;
  const rel = (p: readonly number[]) => on([p[0]! - V.at[0], p[1]! - V.at[1], p[2]! - V.at[2]]);
  return { eye: rel(e.from), aim: e.track ? [0, -5, 2 + e.track] : rel(e.at), up: on([0, 0, 1]) };
}

/** The nozzles about the pad. */
function flames(c: CameraController, { F, at, ax, level, slot }: LaunchSource): Flame[] {
  const on = (l: readonly number[]): V3 => [0, 1, 2].map((k) => ax[0]![k]! * l[0]! + ax[1]![k]! * l[1]! + ax[2]![k]! * l[2]!) as V3;
  const engines: Flame[] = PLUMES.slice(-5).map((J, i) => {
    const o = on(J.p);
    return {
      at: [at[0] + o[0], at[1] + o[1], at[2] + o[2]],
      dir: on(J.d),
      r: J.half[0],
      level: level[i]!,
      kind: i < 3 ? "ssme" : "srb",
    };
  });
  return [...engines, ...kicks(c, F, at, slot)];
}

/** The separation motors of the boosters just let go, about the pad: `at`, where the vehicle is there. */
function kicks(c: CameraController, F: PadFrame, at: V3, slot: number | null): Flame[] {
  const L = c.loose.filter((q) => q.kick && q.t < KICK_SEEN && (q.by ?? null) === slot);
  if (slot !== null) return theirKicks(c, F, L);
  const p = L.length ? place(c) : null;
  if (!p) return [];
  const A = bodyAxes(solarBody("earth")!, p.nav.t);
  const pad = (v: readonly number[]) =>
    dirToPad(
      F,
      [0, 1, 2].map((k) => v[0]! * A[k]![0]! + v[1]! * A[k]![1]! + v[2]! * A[k]![2]!),
    );
  return L.flatMap((q) => {
    const home = (l: readonly number[]) => [0, 1, 2].map((k) => q.axes[0][k]! * l[0]! + q.axes[1][k]! * l[1]! + q.axes[2][k]! * l[2]!);
    const dir = pad(home(q.kick!.dir));
    return q.kick!.at.map((l): Flame => {
      const h = home(l);
      const d = pad([0, 1, 2].map((k) => q.x[k]! - p.x[k]! + h[k]!));
      return { at: [at[0] + d[0], at[1] + d[1], at[2] + d[2]], dir, r: 0.45, level: kickAt(q.t), kind: "sep", age: q.t };
    });
  });
}

/** (another player's: from the pieces' own places about the Earth) */
function theirKicks(c: CameraController, F: PadFrame, L: CameraController["loose"]): Flame[] {
  const A = bodyAxes(solarBody("earth")!, c.nowTime());
  const fixed = (v: readonly number[]) => [0, 1, 2].map((k) => v[0]! * A[k]![0]! + v[1]! * A[k]![1]! + v[2]! * A[k]![2]!);
  return L.flatMap((q) => {
    const home = (l: readonly number[]) => [0, 1, 2].map((k) => q.axes[0][k]! * l[0]! + q.axes[1][k]! * l[1]! + q.axes[2][k]! * l[2]!);
    const dir = dirToPad(F, fixed(home(q.kick!.dir)));
    return q.kick!.at.map((l): Flame => {
      const h = home(l);
      return { at: toPad(F, fixed(q.x.map((x, k) => x + h[k]!))), dir, r: 0.45, level: kickAt(q.t), kind: "sep", age: q.t };
    });
  });
}

/** Where the Shuttle gathers cloud at the speed of sound: the tank's shoulder, then the orbiter's body and wings (ship frame [m]). */
const SHOULDERS = [
  // (the tank's axis: 5.3 m under the orbiter's origin)
  { p: [0, -5.3, 28], r0: 4, r1: 15, length: 13 },
  { p: [0, -3, 5], r0: 9, r1: 23, length: 16 },
] as const;
function collars(V: LaunchSource, air: number): Collar[] {
  const level = vapourAt(V.mach, air);
  if (!(level > 0)) return [];
  const on = (l: readonly number[]) => [0, 1, 2].map((k) => V.ax[0]![k]! * l[0]! + V.ax[1]![k]! * l[1]! + V.ax[2]![k]! * l[2]!);
  const dir = on([0, 0, -1]) as V3;
  return SHOULDERS.map(({ p, r0, r1, length }) => {
    const o = on(p);
    return { at: [V.at[0] + o[0]!, V.at[1] + o[1]!, V.at[2] + o[2]!], dir, r0, r1, length, level };
  });
}

/** `dt` seconds of the scene's clock for the effects of the launch about its pad. */
export function stepLaunchFx(c: CameraController, dt: number) {
  const P = c.pads;
  const V = launchSource(c);
  const site = V?.F.site.id ?? P.fx?.site ?? null;
  if (!site) return;
  const n = P.count;
  const theirs = V !== null && V.slot !== null;
  const busy = theirs || !!c.ascent || (!!n?.running && n.t > -20);
  if (!busy && (!P.fx || P.fx.fx.still)) {
    P.fx = null;
    return;
  }
  const F = frameOf(site);
  // (what is left of a launch from the other pad goes with the next one's beginning)
  if (P.fx?.site !== site)
    P.fx = { site, of: null, fx: new LaunchFx(LC39_FLOW, (e, no) => padGround(e, no, 40)?.u ?? F.site.ground - F.site.deck) };
  P.fx.of = V?.slot ?? null;
  const W = c.weatherNow?.wind;
  const from = (((W?.from ?? 120) + 180) * Math.PI) / 180;
  const w10 = Math.max(W?.u10 ?? 4, 1.5);
  const f = V ? flames(c, V) : [];
  const h = f[0]?.at[2] ?? 0;
  const air = Math.min(airPressure(airAt(solarBody("earth")!.atmosphere, Math.max(h + F.site.deck, 0))) / 101_325, 1);
  P.fx.fx.step(
    {
      t: Math.max(P.fx.fx.t, 0) + dt,
      standing: !!V?.standing,
      // (the water runs until the vehicle is well clear)
      deluge: theirs
        ? V.t !== null && V.t > cueAt("deluge") && V.t < 22
        : (!!n?.running && n.cues.has("deluge")) || (!!c.ascent && c.ascent.t < 22),
      sparks: theirs ? V.t !== null && V.t > cueAt("sparks") && V.t < -5.2 : !!n?.running && n.cues.has("sparks") && n.t < -5.2,
      flames: f,
      wind: [Math.sin(from) * w10, Math.cos(from) * w10, 0],
      air,
      collars: V ? collars(V, air) : [],
    },
    dt,
  );
}

const cueAt = (cue: PadCue) => SHUTTLE_COUNT.find((e) => e.cue === cue)!.at;

/** The effects and the view's place about them, for the renderer; null: none, or too far. */
export function launchFxFrame(c: CameraController, view: CameraController = c): LaunchFxFrame | null {
  const P = c.pads.fx;
  // (a pad held: its effects made ready before they are needed)
  const E = P ? earthView(view) : null;
  if (!P || !E) return null;
  const F = frameOf(P.site);
  const at = toPad(F, E.p0);
  if (Math.hypot(...at) > SEEN) return null;
  const axis = (e: V3) => E.toCam(E.toHome(dirToEarth(F, e)));
  const [e, no, u] = [axis([1, 0, 0]), axis([0, 1, 0]), axis([0, 0, 1])];
  return { fx: P.fx, of: P.of, at, sea: -F.site.deck, right: [e[0], no[0], u[0]], up: [e[1], no[1], u[1]], fwd: [e[2], no[2], u[2]] };
}
