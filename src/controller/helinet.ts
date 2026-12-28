// A helicopter's rescue or exercise as the room sees it (docs/PLAN-RESEAU-APPAREILS.md A4): the one waiting, their raft, the painted pad, the
// loads left on the ground, the orange smoke, the lamp blinking in the dark — each pilot tells its own (the event `htk`), the others' pages
// stand them where they are. (Its two readers of the controller, out of controls.ts: installed on its prototype — `this` the controller.)
import type { CameraController } from "../controls";
import type { HeliGearId } from "../heli/hung";
import { LOADS } from "../heli/line";
import { HELI_TASKS, heliTaskOf, type HeliTaskId } from "../heli/tasks";
import { tr } from "../i18n";
import type { Vec3 } from "../math/vec3";
import type { Renderer } from "../renderer";
import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { M_SECONDS } from "../units";
import { earthGround } from "./droneflight";
import { type HeliThing, heliTaskLamp, heliTaskSmokeAt, heliTaskThings, smokeOver } from "./helitask";
import { earthView } from "./netcraft";

declare module "../controls" {
  interface CameraController {
    /** the others' exercises, by slot (ui/netsession.ts hears them) */
    roomTasks: RoomTasks;
    roomTaskShips: typeof roomTaskShips;
    roomTaskGlares: typeof roomTaskGlares;
  }
}
type Place = { lat: number; lon: number };
/** What a pilot's page says of its exercise: which, what stands on the ground for it [rad, m over the ellipsoid], its smoke, its lamp. */
export interface TaskTold {
  id: HeliTaskId | null;
  things: HeliThing[];
  smoke: Place | null;
  lamp: Place | null;
}
/** at most so many things a page: the one waiting, their raft, the pad, the loads left */
const MOST = 8;
const STANDS = [
  "heli-raft",
  "heli-castaway",
  "heli-victim",
  "heli-pad",
  "heli-crate",
  "heli-bucket",
  "heli-rescuer",
  "heli-survivor",
  "heli-hook",
];
/** seen, drawn within [m] */
const NEAR = 6000,
  LAMP_FAR = 12_000;

const num = (x: unknown, most: number): x is number => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= most;
const placeOf = (x: unknown): Place | null => {
  const p = x as Partial<Place> | null;
  return p && typeof p === "object" && num(p.lat, Math.PI / 2) && num(p.lon, 2 * Math.PI) ? { lat: p.lat, lon: p.lon } : null;
};
/** What a page said of its exercise read; null: not that. */
export function readTaskTold(x: unknown): TaskTold | null {
  const o = x as Partial<Record<keyof TaskTold, unknown>> | null;
  if (!o || typeof o !== "object" || !Array.isArray(o.things) || o.things.length > MOST) return null;
  if (o.id !== null && !HELI_TASKS.some((X) => X.id === o.id)) return null;
  const things: HeliThing[] = [];
  for (const q of o.things as Partial<HeliThing>[]) {
    const p = placeOf(q);
    if (!p || !STANDS.includes(q.id as string) || !num(q.h, 1e4) || !num(q.heading, 10)) return null;
    things.push({ id: q.id as HeliGearId, ...p, h: q.h, heading: q.heading });
  }
  const [smoke, lamp] = [placeOf(o.smoke), placeOf(o.lamp)];
  if ((o.smoke !== null && !smoke) || (o.lamp !== null && !lamp)) return null;
  return { id: o.id as TaskTold["id"], things, smoke, lamp };
}

export class RoomTasks {
  told = new Map<number, TaskTold>();
  hear(slot: number, v: TaskTold | null) {
    if (v) this.told.set(slot, v);
    else this.told.delete(slot);
  }
  clear() {
    this.told.clear();
  }
  /** its exercise's title, for its name's tag; null: none */
  title(slot: number): string | null {
    const X = heliTaskOf(this.told.get(slot)?.id ?? "");
    return X ? tr(X.title) : null;
  }
}

/** Ours as the room is told of it; null: nothing. */
export function taskTold(c: CameraController): TaskTold | null {
  const R = c.flownHeli() ? c.heliRun : null;
  if (!R) return null;
  const X = c.heliTask?.run.state === "flown" ? c.heliTask : null;
  // (what lies where it was left, an exercise or not: its origin is its line's end, over its foot)
  const lying = R.lying.map(
    (l): HeliThing => ({ id: `heli-${l.kind}` as HeliGearId, lat: l.lat, lon: l.lon, h: l.h + LOADS[l.kind].foot, heading: l.heading }),
  );
  const round = (q: HeliThing): HeliThing => ({
    id: q.id,
    ...{ lat: Math.round(q.lat * 1e9) / 1e9, lon: Math.round(q.lon * 1e9) / 1e9 },
    ...{ h: Math.round(q.h * 100) / 100, heading: Math.round(q.heading * 1000) / 1000 },
  });
  const things = [...heliTaskThings(c.heliTask), ...lying].slice(0, MOST).map(round);
  if (!X && !things.length) return null;
  return { id: X?.task.id ?? null, things, smoke: heliTaskSmokeAt(c.heliTask), lamp: heliTaskLamp(c.heliTask) };
}

type Shown = Renderer["combatOthers"][number];
/** What the others' exercises stand on the ground about the view (sim.ts → renderer.combatOthers). */
function roomTaskShips(this: CameraController, view: CameraController = this): Shown[] {
  if (!this.roomTasks.told.size) return [];
  const E = earthView(view);
  if (!E) return [];
  const out: Shown[] = [];
  const cam = (b: readonly number[]) => E.toCam(E.toHome(b as Vec3));
  for (const v of this.roomTasks.told.values())
    for (const q of v.things) {
      const p = geodeticToCart(WGS84_A, WGS84_F, q.lat, q.lon, floorHere(q));
      const d = [0, 1, 2].map((k) => p[k]! - E.p0[k]!) as Vec3;
      if (Math.hypot(...d) > NEAR) continue;
      const [sa, ca, so, co] = [Math.sin(q.lat), Math.cos(q.lat), Math.sin(q.lon), Math.cos(q.lon)];
      const east = [-so, co, 0],
        north = [-sa * co, -sa * so, ca],
        up = [ca * co, ca * so, sa];
      const [s, c] = [Math.sin(q.heading), Math.cos(q.heading)];
      const ahead = [0, 1, 2].map((k) => east[k]! * s + north[k]! * c);
      const left = [0, 1, 2].map((k) => -east[k]! * c + north[k]! * s);
      out.push({ id: q.id, rel: cam(d), axes: [cam(left), cam(up), cam(ahead)], hidden: false, far: true });
    }
  return out;
}
/** its height here: the one told, or our own ground's when the two differ by less than a relief's grain — a roof's stays told */
function floorHere(q: HeliThing): number {
  const g = earthGround(q.lat, q.lon);
  const foot = q.id.startsWith("heli-") && STANDS.indexOf(q.id) > 3 ? (LOADS[q.id.slice(5) as keyof typeof LOADS]?.foot ?? 0) : 0;
  return g !== null && Math.abs(g + foot - q.h) < 4 ? g + foot : q.h;
}

/** The others' smokes, as ours (controller/computer.ts, the contrails' field), in this wind. */
export const roomSmokes = (c: CameraController) =>
  [...c.roomTasks.told].flatMap(([slot, v]) => {
    const m = v.smoke ? smokeOver(c, v.smoke) : null;
    return m ? [{ slot, ...m }] : [];
  });
/** The others' lamps in the dark, blinking (renderer's glares). */
function roomTaskGlares(this: CameraController, view: CameraController = this): Renderer["combatGlares"] {
  const E = this.roomTasks.told.size ? earthView(view) : null;
  if (!E) return [];
  return [...this.roomTasks.told].flatMap(([slot, v]) => {
    const h = v.lamp ? earthGround(v.lamp.lat, v.lamp.lon) : null;
    // (the scene's time counts below nought for most dates: the rest of its division taken up from nought — the lamp stayed lit, 28 Dec 2026)
    const beat = (((E.nav.t * M_SECONDS + slot * 0.3) % 1.4) + 1.4) % 1.4;
    if (!v.lamp || h === null || beat > 0.35) return [];
    const q = geodeticToCart(WGS84_A, WGS84_F, v.lamp.lat, v.lamp.lon, h + 1.3);
    const d = [0, 1, 2].map((k) => q[k]! - E.p0[k]!) as Vec3;
    return Math.hypot(...d) > LAMP_FAR ? [] : [{ rel: E.toCam(E.toHome(d)), r: 0.12, rgb: [1, 0.93, 0.8] as Vec3, small: true }];
  });
}

export function installHeliNet(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { roomTaskShips, roomTaskGlares });
}
