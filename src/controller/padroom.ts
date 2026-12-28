// The launch pads in a room (docs/PLAN-RESEAU-APPAREILS.md A2): who stands on which, told by each pilot (the event `pad`: its site, its
// towers and arms, its count) — one Shuttle a pad, no other standing where one is or has just left —; another's Shuttle climbing: what it
// lets go, seen falling away, and what its launch does to the air about its pad (controller/launchfx.ts plays it, near ours or alone).
import { type Air, airAt } from "../aero";
import type { CameraController } from "../controls";
import { t, tf } from "../i18n";
import { PAD_CLEAR, type PadPose } from "../launch/parts";
import { countClock, movePad, padStill } from "../launch/sequence";
import { VEHICLE } from "../launch/layout";
import { dirToPad, launchSite, type LaunchSiteId, type PadFrame, toEarth, toPad } from "../launch/sites";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { ourState } from "../system/our-side";
import { toBodyFixed } from "../system/our-surface";
import { bodyAxes, M_METRES, solarBody } from "../system/solar";
import { M_SECONDS } from "../units";
import type { LaunchBang } from "../launch/sound";
import type { Vec3 } from "../math/vec3";
import type { Loose } from "./ascent";
import { type NetShip, netFrame } from "./netcraft";

/** A pilot's pad as told: the one its Shuttle stands on, flown or left there (`parked`), or the one it has left for the sky (`gone`). */
export interface PadTold {
  id: LaunchSiteId;
  who: "flown" | "parked" | "gone";
  pose: PadPose;
  goal: PadPose;
  /** its count: held at so many seconds to the lift-off, or running to one at this scene time [s]; neither: none */
  t: number | null;
  lift: number | null;
}
const PARTS = Object.keys(PAD_CLEAR) as (keyof PadPose)[];
const share = (x: unknown): x is number => typeof x === "number" && x >= 0 && x <= 1;
const poseOf = (x: unknown): PadPose | null => {
  const p = x as Record<string, unknown> | null;
  if (!p || typeof p !== "object" || !PARTS.every((k) => share(p[k]))) return null;
  return Object.fromEntries(PARTS.map((k) => [k, p[k]])) as unknown as PadPose;
};
/** What a page said of its pad read; null: not that. */
export function readPadTold(x: unknown): PadTold | null {
  const o = x as Partial<Record<keyof PadTold, unknown>> | null;
  if (!o || typeof o !== "object") return null;
  const site = launchSite(String(o.id));
  const pose = poseOf(o.pose),
    goal = poseOf(o.goal);
  const at = (v: unknown, most: number) => v === null || (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= most);
  if (!site || !pose || !goal || !["flown", "parked", "gone"].includes(o.who as string) || !at(o.t, 1e4) || !at(o.lift, 1e13)) return null;
  return { id: site.id, who: o.who as PadTold["who"], pose, goal, t: o.t as number | null, lift: o.lift as number | null };
}

const nowS = (c: CameraController) => c.nowTime() * M_SECONDS;

export class RoomPads {
  told = new Map<number, PadTold>();
  /** what each one's Shuttle still carried last, to see it let go */
  private had = new Map<number, { tank: boolean; boosters: boolean; lit: boolean }>();
  /** the room's names (ui/netsession.ts) */
  nameOf: (slot: number) => string = (s) => `#${s}`;
  me = -1;

  hear(slot: number, v: PadTold | null) {
    if (!v) return void this.told.delete(slot);
    // (said again: its parts go on from where they are here, if they are on their way there)
    const was = this.told.get(slot);
    const same = was && was.id === v.id && padStill(was.goal, v.goal) && PARTS.every((k) => Math.abs(was.pose[k] - v.pose[k]) < 0.1);
    this.told.set(slot, same ? { ...v, pose: was.pose } : v);
  }
  drop(slot: number) {
    this.told.delete(slot);
    this.had.delete(slot);
  }
  clear() {
    this.told.clear();
    this.had.clear();
  }
  /** who has a pad (the lowest slot, if two said so at once); null: nobody but us */
  at(id: LaunchSiteId): { slot: number; v: PadTold } | null {
    const on = [...this.told].filter(([, v]) => v.id === id).sort((a, b) => rank(a[1]) - rank(b[1]) || a[0] - b[0])[0];
    return on ? { slot: on[0], v: on[1] } : null;
  }
  /** seconds to the lift-off of one's count (climbing: since it); null: no count */
  count(c: CameraController, slot: number): number | null {
    const v = this.told.get(slot);
    return !v || v.who === "parked" ? null : v.lift !== null ? nowS(c) - v.lift : v.t;
  }
  /** its parts on their way; what each Shuttle has let go since the last frame */
  step(c: CameraController, dt: number) {
    for (const v of this.told.values()) if (dt > 0 && !padStill(v.pose, v.goal)) v.pose = movePad(v.pose, v.goal, dt);
    const last = this.had;
    // (one not seen this frame — gone, another craft taken —: what it had is forgotten)
    this.had = new Map();
    for (const s of netFrame.ships) {
      const S = s.id === "shuttle" && !s.ghost ? s.state.vis.shuttle : undefined;
      const was = last.get(s.slot);
      if (!S) continue;
      this.had.set(s.slot, { tank: S.tank, boosters: S.boosters, lit: S.srb > 0 });
      if (was && !was.lit && S.srb > 0) lent.bang?.(c, "boosters", s.slot);
      // (in the air: a flight begun anew elsewhere drops nothing)
      if (!was || s.state.flags & 1) continue;
      if (was.boosters && !S.boosters && S.tank) letGo(c, "shuttle-srb", s);
      if (was.tank && !was.boosters && !S.tank && s.state.vis.throttle < 0.9) letGo(c, "shuttle-tank", s);
    }
  }
}
const rank = (v: PadTold) => (v.who === "gone" ? 1 : 0);

/** the drop itself and its bang, lent by the ascent (controller/ascent.ts: this module is read by it) */
export const lent: {
  parts: ((c: CameraController, id: Loose["id"], x: Vec3, v: Vec3, ax: [Vec3, Vec3, Vec3], by: number) => void) | null;
  bang: ((c: CameraController, kind: LaunchBang, by: number) => void) | null;
} = { parts: null, bang: null };
function letGo(c: CameraController, id: Loose["id"], s: NetShip) {
  const E = ourState("earth", c.nowTime());
  const v = homeSpeed(c, s);
  if (!v) return;
  const x = [0, 1, 2].map((k) => (s.X[k]! - E.pos[k]!) * M_METRES) as Vec3;
  lent.parts?.(c, id, x, v, s.axesHome, s.slot);
  lent.bang?.(c, id === "shuttle-srb" ? "separation" : "tank", s.slot);
}
/** its velocity about the Earth's centre, inertial [m/s] */
function homeSpeed(c: CameraController, s: NetShip): Vec3 | null {
  if (s.state.body !== 0) return null;
  if (s.state.frame === 1) return [...s.state.v];
  if (s.state.frame !== 0) return null;
  const A = bodyAxes(solarBody("earth")!, c.nowTime());
  // (over its ground, and the ground's own turn: ω × r)
  const [p, u] = [s.state.p, s.state.v];
  const w = 7.292115e-5;
  const q = [u[0] - w * p[1], u[1] + w * p[0], u[2]];
  return [0, 1, 2].map((i) => q[0]! * A[0]![i]! + q[1]! * A[1]![i]! + q[2]! * A[2]![i]!) as Vec3;
}

/** Our pad as the room is told of it; null: none of ours. */
export function padTold(c: CameraController): PadTold | null {
  const P = c.pads;
  const id = P.on ?? P.parked?.id ?? P.flown;
  if (!id) return null;
  const S = P.at[id];
  const n = P.on ? P.count : null;
  return {
    ...{ id, who: P.on ? "flown" : P.parked ? "parked" : "gone", pose: { ...S.pose }, goal: { ...S.goal } },
    t: n && !n.running ? n.t : null,
    // (climbing: when it left — its water still runs, its smoke's age)
    lift: n?.running ? nowS(c) - n.t : !P.on && c.ascent ? nowS(c) - c.ascent.t : null,
  };
}
/** what changes in it but its parts' way and its clock's own running: said at once when it does */
export const padKey = (v: PadTold | null) =>
  v ? JSON.stringify([v.id, v.who, v.goal, v.t === null ? null : Math.round(v.t), v.lift === null ? null : Math.round(v.lift)]) : "";

/** The pad to stand on for the one asked: itself, or the other if another player's Shuttle has it; null: both are taken. What to say. */
export function padFree(c: CameraController, id: LaunchSiteId): { id: LaunchSiteId; say: string | null } | { id: null; say: string } {
  const R = c.pads.room;
  const by = R.at(id);
  if (!by || by.v.who === "gone") return { id, say: null };
  const other: LaunchSiteId = id === "lc39a" ? "lc39b" : "lc39a";
  const by2 = R.at(other);
  if (by2 && by2.v.who !== "gone")
    return { id: null, say: tf("Both launch pads are taken: {0}, {1}", R.nameOf(by.slot), R.nameOf(by2.slot)) };
  return { id: other, say: tf("{0} is on that pad: yours is {1}", R.nameOf(by.slot), t(launchSite(other)!.name)) };
}
/** Two on one pad — both stood there before they met —: the later comer's slot goes to the other, its count not running. What was said. */
export function padYield(c: CameraController): string | null {
  const P = c.pads;
  const by = P.on ? P.room.at(P.on) : null;
  if (!P.on || !by || by.v.who === "gone" || by.slot > P.room.me || P.count?.running) return null;
  const to = padFree(c, P.on);
  if (!to.id) return null;
  c.padPlace(to.id);
  return to.say;
}
/** Where the others stand to see a launch: on the flat ground south of the mound's ramp, facing the pad, side by side [m, the pad's frame] */
const WATCH = { south: 520, apart: 45, abreast: 5 } as const;
/** Going beside a player's Shuttle on its tank. Standing on its pad: at the pad's foot, `slot` our place there (a Shuttle of ours: the
 *  other pad, `pad`). Climbing: not there. Null: a Shuttle in flight as any craft. */
export function besidePad(
  s: NetShip,
  frames: readonly PadFrame[],
  slot: number,
): { lat: number; lon: number; away: number; pad: LaunchSiteId } | "climbing" | null {
  if (s.id !== "shuttle" || !s.state.vis.shuttle?.tank) return null;
  const F = frames.find((f) => standsAt(f)?.slot === s.slot);
  if (!F) return s.state.flags & 1 ? null : "climbing";
  const at = [((slot % WATCH.abreast) - (WATCH.abreast - 1) / 2) * WATCH.apart, -WATCH.south, 0];
  const g = cartToGeodetic(WGS84_A, WGS84_F, toEarth(F, at));
  const deg = 180 / Math.PI;
  return { lat: g.lat * deg, lon: g.lon * deg, away: Math.hypot(at[0]! - VEHICLE[0], at[1]! - VEHICLE[1]), pad: F.site.id };
}
/** « T−00:45 » for one's tag while its count is on; null: none. */
export function padClock(c: CameraController, slot: number): string | null {
  const v = c.pads.room.told.get(slot);
  const n = c.pads.room.count(c, slot);
  return v && n !== null && n < 0 ? `${countClock(n)}${v.lift === null ? ` · ${t("held")}` : ""}` : null;
}
/** Another's Shuttle standing at a pad's vehicle place, seen there whatever its page tells (an older one's says nothing). */
export function standsAt(F: PadFrame): NetShip | null {
  const q = toEarth(F, VEHICLE);
  return (
    netFrame.ships.find(
      (s) =>
        s.id === "shuttle" &&
        !s.ghost &&
        s.state.frame === 0 &&
        s.state.body === 0 &&
        Math.hypot(...s.state.p.map((x, k) => x - q[k]!)) < 60,
    ) ?? null
  );
}

/** A launch as its effects and its sound read it. `slot`: another player's; null: ours. */
export interface LaunchSource {
  slot: number | null;
  F: PadFrame;
  standing: boolean;
  /** seconds to the lift-off, or since it; null: no count */
  t: number | null;
  /** the three main engines', the two boosters' levels */
  level: number[];
  /** the vehicle in the pad's frame: its place [m], its axes (left, top, nose) */
  at: Vec3;
  ax: readonly Vec3[];
  mach: number;
}
/** another's launch is played from so long before its engines until they are cut; its smoke then goes on by itself [s] */
const FROM = -20;
/** Another's launch under way, the nearest to its pad's lift-off first; null: none. */
export function roomLaunch(c: CameraController, frameOf: (id: LaunchSiteId) => PadFrame): LaunchSource | null {
  const R = c.pads.room;
  const time = c.nowTime();
  const out: LaunchSource[] = [];
  for (const s of netFrame.ships) {
    const S = s.id === "shuttle" && !s.ghost && s.state.body === 0 ? s.state.vis.shuttle : undefined;
    const v = R.told.get(s.slot);
    if (!S?.tank || !v || v.who === "parked") continue;
    const n = R.count(c, s.slot);
    const standing = v.who === "flown" && (s.state.flags & 1) !== 0;
    const lit = S.srb > 0 || S.main.some((x) => x > 0);
    if (!lit && !(standing && n !== null && n > FROM && v.lift !== null)) continue;
    const F = frameOf(v.id);
    // (where it is now: its samples were read at the last image)
    const dt = Math.min(Math.max(time * M_SECONDS - s.state.t, 0), 0.25);
    const u = s.state.v;
    const q =
      s.state.frame === 0
        ? s.state.p.map((x, k) => x + u[k]! * dt)
        : toBodyFixed("earth", s.X.map((x, k) => x + (homeSpeed(c, s)![k]! * dt) / M_METRES) as Vec3, time).map((x) => x * M_METRES);
    const A = bodyAxes(solarBody("earth")!, time);
    const ax = s.axesHome.map((a) =>
      dirToPad(
        F,
        [0, 1, 2].map((k) => a[0] * A[k]![0]! + a[1] * A[k]![1]! + a[2] * A[k]![2]!),
      ),
    );
    const at = toPad(F, q);
    const air: Air = airAt(solarBody("earth")!.atmosphere, Math.max(at[2]! + F.site.deck, 0));
    out.push({
      ...{ slot: s.slot, F, standing, t: n, at: at as Vec3, ax: ax as Vec3[] },
      level: [...S.main, S.srb, S.srb],
      mach: s.state.frame === 0 && !standing ? Math.hypot(...u) / Math.max(air.a, 1) : 0,
    });
  }
  return out.sort((a, b) => a.at[2] - b.at[2])[0] ?? null;
}
