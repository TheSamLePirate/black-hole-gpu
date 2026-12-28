// The CameraController — a launch filmed and heard (docs/PLAN-NAVETTE-HELICOPTERES.md N6e): the « director » view cut by the launch's own
// cameras (src/launch/cameras.ts) while the vehicle stands on its pad or climbs, and the sound of its engines as it reaches the eye
// (src/launch/sound.ts) — late from afar, at once aboard —, which shakes the camera when it comes. Nothing here acts on the flight.
import { airAt } from "../aero";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { t } from "../i18n";
import { launchCut, type LaunchCamId, launchPose, type LaunchScene } from "../launch/cameras";
import { loudAt, type LaunchBang, LaunchEar } from "../launch/sound";
import type { V3 } from "../launch/layout";
import { shipToCamera } from "../mounts";
import { solarBody } from "../system/solar";
import { launchFrame, launchSource, launchVehicle } from "./launchfx";
import { dirToEarth, toPad } from "../launch/sites";
import { earthView } from "./netcraft";
import type { LaunchSource } from "./padroom";

/** What the launch gives the sound this frame (audio/director.ts). */
export interface LaunchSound {
  /** where it comes from, in the camera's frame (x right, y up, z into the view), its distance [m] */
  dir: V3;
  dist: number;
  srb: number;
  ssme: number;
  dop: number;
  /** how late it is [s] */
  lag: number;
  aboard: boolean;
  /** the water on the pad, how loud */
  water: number;
  bangs: { kind: LaunchBang; level: number }[];
  /** another player's launch: heard, it does not shake our craft */
  theirs?: boolean;
}
export class LaunchAir {
  ear = new LaunchEar();
  /** its own clock [s] */
  t = 0;
  now: LaunchSound | null = null;
  /** whose launch it hears (a slot; null: ours) */
  of: number | null = null;
}

/** the launch cameras' names, for the card and the toasts */
export const LAUNCH_CAM_NAMES: Record<LaunchCamId, () => string> = {
  wide: () => t("the pad, wide"),
  hatch: () => t("the crew's arm"),
  crown: () => t("the tank's top"),
  engines: () => t("the engines"),
  deck: () => t("the deck: the water"),
  nozzles: () => t("under the engines"),
  lean: () => t("the stack leaning"),
  cabin: () => t("the cabin, from the tower"),
  liftoff: () => t("the lift-off, from the water tower"),
  tower: () => t("the top of the tower"),
  roll: () => t("the roll, long lens"),
  helicopter: () => t("the helicopter"),
  beach: () => t("the beach, five kilometres off"),
  sonic: () => t("the chase aircraft: Mach 1"),
  tank: () => t("the tank's camera"),
  chase: () => t("behind and below"),
  apart: () => t("the boosters let go"),
  limb: () => t("before the Earth's limb"),
  ahead: () => t("from ahead"),
  farewell: () => t("the engines cut"),
};

/** The launch as its director reads it; null: no launch under way, no Shuttle on a pad. */
export function launchScene(c: CameraController): LaunchScene | null {
  const A = c.ascent;
  const F = fleet.active === "shuttle" ? launchFrame(c) : null;
  const V = F && (c.pads.on || A) ? launchVehicle(c, F) : null;
  if (!V) return null;
  return {
    t: A ? A.t : (c.pads.count?.t ?? null),
    climbing: !!A,
    boosters: fleet.stack?.boost != null,
    cut: A?.cut ?? null,
    at: V.at,
    ax: V.ax,
    clock: c.cineClock,
    decks: (c.weatherNow?.layers ?? []).filter((l) => l.cover > 0.6).map((l) => [l.base, l.top] as const),
  };
}

/** The director's view, cut by the launch: placed (cineOut, cineFov) and which camera; null: not a launch, or a shot of the flight's held. */
export function launchDirect(c: CameraController): LaunchCamId | null {
  if ((c.s.cineShot ?? "auto") !== "auto") return null;
  const s = launchScene(c);
  if (!s) return null;
  const { id, age } = launchCut(s);
  const p = launchPose(id, s, age);
  const ship = (v: readonly number[]): V3 => s.ax.map((a) => a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!) as V3;
  const rel = (q: V3) => ship([q[0] - s.at[0], q[1] - s.at[1], q[2] - s.at[2]]);
  c.cineOut = { eye: rel(p.eye), aim: rel(p.aim), up: ship(p.up) };
  c.cineFov = Math.min(Math.max(p.fov / c.cineZoom, 0.3), 120);
  return id;
}
/** The camera on now, if the launch's director has the view. */
export function launchCamNow(c: CameraController): LaunchCamId | null {
  const s = c.outsideView() === "director" && (c.s.cineShot ?? "auto") === "auto" ? launchScene(c) : null;
  return s ? launchCut(s).id : null;
}

/** Something that bangs once, now, where the vehicle is (`by`: another player's, by slot — heard if its launch is the one heard). */
export function launchBang(c: CameraController, kind: LaunchBang, by: number | null = null) {
  if (by !== null && c.pads.fx?.of !== by) return;
  const L = c.pads.air;
  const last = L.ear.past.at(-1);
  if (last) L.ear.bang(kind, { ...last, t: L.t });
}

/** `dt` seconds of the scene's: what the engines do put in the past, what of it reaches the eye now. */
export function stepLaunchAir(c: CameraController, dt: number) {
  const L = c.pads.air;
  const src = launchSource(c);
  const theirs = src !== null && src.slot !== null;
  const V = theirs || fleet.active === "shuttle" ? src : null;
  const F = V?.F ?? null;
  // (the ear on another launch than the last: what was on its way is not this one's)
  if (V && V.slot !== L.of) L.ear.clear();
  if (V) L.of = V.slot;
  if (dt > 0) L.t += dt;
  const [m0, m1, m2, boost] = (V?.level ?? [0, 0, 0, 0, 0]) as [number, number, number, number, number];
  const srb = V ? boost : 0,
    ssme = V ? (m0 + m1 + m2) / 3 : 0;
  // (quiet: nothing lit, nothing left on its way)
  if (!F || !V || (!srb && !ssme && !L.ear.past.some((q) => q.srb > 0 || q.ssme > 0) && !c.pads.fx?.fx.water)) {
    L.ear.clear();
    L.now = null;
    return;
  }
  const air = Math.min(airAt(solarBody("earth")!.atmosphere, Math.max(V.at[2] + F.site.deck, 0)).rho / 1.225, 1);
  if (dt > 0) L.ear.step({ t: L.t, at: V.at, srb, ssme, air });
  if (theirs) return void (L.now = heardFrom(c, V, L));
  // the eye: where it is about the vehicle, its axes
  const { S, t: at } = shipToCamera(c.shipPose(), c.s.shipLookYaw, c.s.shipLookPitch);
  const pad = (l: readonly number[]): V3 => [0, 1, 2].map((k) => V.ax[0]![k]! * l[0]! + V.ax[1]![k]! * l[1]! + V.ax[2]![k]! * l[2]!) as V3;
  const rows = S.map((r) => pad(r)) as [V3, V3, V3];
  const eye = [0, 1, 2].map((k) => V.at[k]! - (rows[0][k]! * at[0] + rows[1][k]! * at[1] + rows[2][k]! * at[2])) as V3;
  const cam = launchCamNow(c);
  const p = cam ? launchPose(cam, launchScene(c)!, 0) : null;
  const view = c.outsideView();
  const aboard = view === null || !!p?.aboard;
  // (a view that flies along with it — about it, a chase —: beside it, not in the still air it leaves behind)
  const along = p ? !!p.along : !!c.ascent && view !== "flyby" && !(view === "free" && c.pads.eye);
  const to = (q: readonly number[]) => {
    const d = [q[0]! - eye[0], q[1]! - eye[1], q[2]! - eye[2]];
    return rows.map((r) => r[0] * d[0]! + r[1] * d[1]! + r[2] * d[2]!) as V3;
  };
  const was = L.now?.bangs ?? [];
  // the water: heard from the pad, its own way late
  const W = c.pads.fx?.fx.water;
  const dPad = Math.hypot(...eye);
  const water = W && W.to === null && c.pads.fx!.fx.t - W.from > dPad / 340 ? 0.8 * loudAt(dPad, 1) : 0;
  if (along && !aboard) {
    const d = to(add3(V.at, V.ax[2]!, -20));
    const dist = Math.hypot(...d);
    // (a game's licence in thin air: dulled and low, never silent)
    const k = Math.max(loudAt(dist, air), 0.22 * loudAt(dist, 1));
    L.now = { dir: d, dist, srb: srb * k, ssme: ssme * k, dop: 1, lag: 0, aboard, water, bangs: was };
    for (const b of L.ear.takeAll(L.t)) L.now.bangs.push({ kind: b, level: k });
    return;
  }
  if (aboard) {
    // (through the structure: all of it at once, the air's share gone as it thins)
    const k = 0.55 + 0.45 * Math.sqrt(air);
    const a = to(add3(V.at, V.ax[2]!, -20));
    L.now = { dir: a, dist: 20, srb: srb * k, ssme: 0.55 * ssme * k, dop: 1, lag: 0, aboard, water: 0.4 * water, bangs: was };
    for (const b of L.ear.takeAll(L.t)) L.now.bangs.push({ kind: b, level: 1 });
    return;
  }
  const H = L.ear.hear(eye, L.t);
  L.now = H
    ? { dir: to(H.at), dist: H.dist, srb: H.srb, ssme: H.ssme, dop: H.dop, lag: H.lag, aboard, water, bangs: [...was, ...H.bangs] }
    : { dir: to(V.at), dist: Math.hypot(...to(V.at)), srb: 0, ssme: 0, dop: 1, lag: 0, aboard, water, bangs: was };
}
/** Another player's launch as it reaches us: late from afar, from where it was. */
function heardFrom(c: CameraController, V: LaunchSource, L: LaunchAir): LaunchSound | null {
  const E = earthView(c);
  if (!E) return null;
  const eye = toPad(V.F, E.p0) as V3;
  const to = (q: readonly number[]) => E.toCam(E.toHome(dirToEarth(V.F, [q[0]! - eye[0], q[1]! - eye[1], q[2]! - eye[2]]))) as V3;
  const W = c.pads.fx?.fx.water;
  const dPad = Math.hypot(...eye);
  const water = W && W.to === null && c.pads.fx!.fx.t - W.from > dPad / 340 ? 0.8 * loudAt(dPad, 1) : 0;
  const was = L.now?.bangs ?? [];
  const H = L.ear.hear(eye, L.t);
  if (!H) {
    const d = to(V.at);
    return { dir: d, dist: Math.hypot(...d), srb: 0, ssme: 0, dop: 1, lag: 0, aboard: false, water, bangs: was, theirs: true };
  }
  const { dist, srb, ssme, dop, lag } = H;
  return { dir: to(H.at), dist, srb, ssme, dop, lag, aboard: false, water, bangs: [...was, ...H.bangs], theirs: true };
}
const add3 = (a: readonly number[], b: readonly number[], k: number): V3 => [a[0]! + b[0]! * k, a[1]! + b[1]! * k, a[2]! + b[2]! * k];

/** What the sound plays this frame: its bangs taken with it. */
export function launchSound(c: CameraController): LaunchSound | null {
  const L = c.pads.air.now;
  if (!L) return null;
  const out = { ...L };
  L.bangs = [];
  return out;
}

/** How hard the launch shakes the view (0 … 1.2): by the structure aboard, by the sound that has reached it elsewhere — a long lens's share
 *  of it its field's; null: no launch. */
export function launchShake(c: CameraController): number | null {
  const L = c.pads.air.now;
  if (!L || L.theirs) return null;
  const k = L.aboard ? 0.75 * L.srb + 0.3 * L.ssme : 1.1 * L.srb + 0.35 * L.ssme;
  return k * (c.cineOn && c.cineFov !== null ? Math.min(Math.max(c.cineFov / 50, 0.05), 1) : 1);
}
