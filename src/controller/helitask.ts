// The CameraController — the helicopters' lessons and rescues (docs/PLAN-NAVETTE-HELICOPTERES.md, H7; heli/tasks.ts the steps and the marks):
// begun where the helicopter is, or at its real place; the flight never paused, each step said, shown on the HUD with its place, judged each
// frame; the one looked for waiting there, strapped in by the rescuer, winched up, brought home; the best marks kept.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import type { CameraController } from "../controls";
import { type HeliTask, heliTaskOf, HELI_TASKS, type Person, type TaskEvent, TaskRun } from "../heli/tasks";
import { HOIST, lean, LOADS } from "../heli/line";
import type { HeliGearId } from "../heli/hung";
import { t, tf, tr } from "../i18n";
import type { Vec3 } from "../math/vec3";
import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { geoidN } from "../system/geoid";
import { bodyAxes, solarBody } from "../system/solar";
import { store } from "../util/storage";
import { earthGround } from "./droneflight";
import type { HeliRun } from "./heliflight";
import { earthView } from "./netcraft";

declare module "../controls" {
  interface CameraController {
    /** the lesson or the rescue flown (null: none) */
    heliTask?: HeliTaskFlown | null;
    heliTaskStart: typeof heliTaskStart;
    /** an exercise flown to its end: its marks out of 100 (the room's board: ui/netsession.ts) */
    onHeliTaskDone?: (id: HeliTask["id"], title: string, marks: number) => void;
    heliTaskStop: typeof heliTaskStop;
    heliTaskState: typeof heliTaskState;
    heliTaskCue: typeof heliTaskCue;
    heliTaskGlares: typeof heliTaskGlares;
  }
}

const D = Math.PI / 180;
const R_MEAN = 6_371_008.8;
const BEST_KEY = "kerr.heliTasks";
/** the rescuer straps them in from this near [m], in so long [s]; one is found in the beam this wide [cos], this far [m], held so long [s];
 *  aboard, they weigh */
const STRAP = { near: 5, for: 5 };
const BEAM = { cos: Math.cos(7 * D), far: 400, for: 0.8 };
const WEIGHS = LOADS.survivor.mass - LOADS.rescuer.mass;

type Place = { lat: number; lon: number };
export interface HeliTaskFlown {
  task: HeliTask;
  run: TaskRun;
  /** its places [rad], where it began */
  places: Record<string, Place>;
  at: Place & { heading: number };
  person: Person;
  /** how long the rescuer has been by them, the beam on them [s] */
  strap: number;
  seen: number;
  /** its heading last frame [rad] */
  heading: number;
  still: number;
  /** its pad's height over the ellipsoid [m] — a roof's —, read again now and then */
  pad: { h: number | null; in: number };
}

/** The best marks kept, by task. */
export const heliTaskBests = (): Record<string, number> => store.getJSON<Record<string, number>>(BEST_KEY, {});
/** The lessons and the rescues, as the panels, `__bh` and TARS list them. */
export function heliTasks() {
  const B = heliTaskBests();
  return HELI_TASKS.map((x) => ({
    ...{ id: x.id, kind: x.kind, title: tr(x.title), brief: tr(x.brief), level: x.level, steps: x.steps.length },
    ...{ date: x.start?.date ?? null, best: B[x.id] ?? null },
  }));
}

/** One begun: the helicopter set at its start, its first step said. */
function heliTaskStart(this: CameraController, id: string): string {
  const F0 = this.flownHeli();
  if (!F0) return t("No helicopter flown");
  const X = heliTaskOf(id);
  if (!X) return tf("No such exercise: {0}", id);
  // (H8: a rescue is a hoist's work: the H145's)
  if (X.kind === "rescue" && !F0.K.hoist) return t("A rescue needs a hoist: take the H145");
  this.heliTask = null;
  const g = F0.geodetic();
  const [f] = F0.localAxes();
  const at = X.start
    ? { lat: X.start.lat * D, lon: X.start.lon * D, heading: X.start.hdg * D }
    : { lat: g.lat, lon: g.lon, heading: Math.atan2(f[0], f[1]) };
  F0.state.fuel = Math.max(F0.state.fuel, Math.min(500, F0.K.tank));
  this.heliSet(at);
  const F = this.heliRun!.flight;
  F.load = CABIN;
  this.heliRun!.lying = [];
  if (!X.start && F.wet && !F.under) return t("Over the water: an exercise begins on land");
  if (X.air) {
    const h = earthGround(at.lat, at.lon);
    if (h === null) return t("The helicopter waits for the ground to load");
    const why = this.heliAir({ lat: at.lat / D, lon: at.lon / D, h: h + X.air.agl, hdg: at.heading / D, speed: X.air.speed });
    if (why) return why;
  }
  const s = Math.sin(at.heading),
    c = Math.cos(at.heading);
  const places = Object.fromEntries(
    Object.entries(X.places).map(([k, p]): [string, Place] => {
      if ("lat" in p) return [k, { lat: p.lat * D, lon: p.lon * D }];
      const north = p.along * c - p.across * s,
        east = p.along * s + p.across * c;
      return [k, { lat: at.lat + north / R_MEAN, lon: at.lon + east / (R_MEAN * Math.cos(at.lat)) }];
    }),
  );
  this.heliTask = {
    ...{ task: X, run: new TaskRun(X), places, at, person: X.person?.dark ? "waiting" : "found" },
    ...{ strap: 0, seen: 0, heading: at.heading, still: 0, pad: { h: null, in: 0 } },
  };
  act(this, this.heliTask);
  this.heliShow();
  return `${tr(X.title)} — ${tr(X.steps[0]!.say)}`;
}
/** what is aboard besides its fuel and its crew, at first [kg] (heli/flight.ts) */
const CABIN = 260;

/** The exercise let go. What to say. */
function heliTaskStop(this: CameraController): string {
  const X = this.heliTask;
  if (!X) return this.flownHeli() ? t("No exercise") : t("No helicopter flown");
  this.heliTask = null;
  const F = this.heliRun?.flight;
  if (F) F.load = CABIN;
  return tf("Exercise left: {0}", tr(X.task.title));
}

/** What a step asks of the controller as it begins. */
function act(c: CameraController, X: HeliTaskFlown) {
  const S = X.task.steps[X.run.step];
  const R = c.heliRun!;
  if (S?.act === "crate") {
    const p = X.places.crate!;
    R.lying.push({ kind: "crate", ...p, h: earthGround(p.lat, p.lon) ?? 0, heading: X.at.heading });
  } else if (S?.act === "cut") for (const id of ["engine1", "engine2"] as const) c.heliFail(id);
}

/** (heliStep, after the flight's frame of `sec` seconds) The one looked for, the sample, the steps, what happened said. */
export function heliTaskStep(c: CameraController, R: HeliRun, sec: number): void {
  const X = c.heliTask;
  if (!X || !(sec > 0) || X.run.state !== "flown") return;
  const F = R.flight;
  // (its ground still coming in: not begun, its time not counted)
  if (F.wait > 0) return;
  // (laid before its ground was known: on it now)
  for (const l of R.lying) if (l.kind === "crate" && !F.line) l.h = earthGround(l.lat, l.lon) ?? l.h;
  if (X.task.person) person(c, X, R, sec);
  X.pad.in -= sec;
  const pad = X.task.pad ? X.places[X.task.pad] : null;
  if (pad && X.pad.in <= 0) {
    // (often until the lift-off: the fine relief comes in under it then — at the DZ des Bois 2.3 m lower than the first read, the pad left
    // in the air for two seconds, and in every picture taken meanwhile, 29 Dec 2026)
    X.pad.in = X.run.step === 0 ? 0.2 : 2;
    X.pad.h = floorOf(F, pad);
  }
  const S = F.sensed();
  const place = X.places[X.task.steps[X.run.step]!.at ?? ""];
  const L = F.line;
  const crate = R.lying.find((l) => l.kind === "crate");
  const far = (a: Place, b: Place) => Math.hypot((a.lat - b.lat) * R_MEAN, (a.lon - b.lon) * R_MEAN * Math.cos(a.lat));
  const from = F.offsetTo(X.at.lat, X.at.lon);
  const turned = Math.atan2(Math.sin(S.heading - X.heading), Math.cos(S.heading - X.heading)) / D;
  X.heading = S.heading;
  const ev = X.run.stepWith({
    ...{ dt: sec, onGround: S.onGround, agl: S.radar, east: -from[0], north: -from[1] },
    dist: place ? Math.hypot(...F.offsetTo(place.lat, place.lon)) : Number.POSITIVE_INFINITY,
    ...{ speed: Math.hypot(S.ahead, S.right), climb: S.climb, turned, nr: S.nr, touch: F.touch, lost: !!F.lost },
    engines: F.state.engines.filter(Boolean).length,
    ...{ hook: !!L && !L.free && L.at !== HOIST.at, hoist: !!L && !L.free && L.at === HOIST.at },
    lean: L && !L.free && !L.down && L.length > 3 ? lean(L, F.R) : 0,
    crate: crate && X.places.pad && !L ? far(crate, X.places.pad) : null,
    person: X.person,
  });
  for (const e of ev) say(c, X, e);
}

/** The floor at a place — a roof's, else the ground's —, over the ellipsoid [m]. */
function floorOf(F: HeliRun["flight"], p: Place): number | null {
  const [e, n] = F.offsetTo(p.lat, p.lon);
  const s = F.state.p;
  const near = Math.hypot(e, n) < 900 ? (F.world.solids?.(F.anchor, [s[0]! + e, s[1]! + n, s[2]!], 9) ?? []) : [];
  const z = F.floorAt(e, n, Number.POSITIVE_INFINITY, near);
  return z === null ? null : z + F.anchor.h;
}

/** Someone waiting: found in the beam, strapped in on the cable, aboard, set down at home. */
function person(c: CameraController, X: HeliTaskFlown, R: HeliRun, sec: number) {
  const F = R.flight;
  const P = X.task.person!;
  const p = X.places[P.at]!;
  const [east, north] = F.offsetTo(p.lat, p.lon);
  const L = F.line;
  if (X.person === "waiting") {
    const h = earthGround(p.lat, p.lon);
    const up = h === null ? 0 : h + 1 - F.height();
    const d = Math.hypot(east, north, up);
    const way = lookOf(c, F);
    const lit = R.search && way && d < BEAM.far && (way[0] * east + way[1] * north + way[2] * up) / Math.max(d, 1) > BEAM.cos;
    X.seen = lit ? X.seen + sec : 0;
    if (X.seen > BEAM.for) {
      X.person = "found";
      c.onPilotMessage?.(t("There she is, in the beam"));
    }
  } else if (X.person === "found") {
    const by = L && !L.free && L.at === HOIST.at && L.down && Math.hypot(L.r[0] - east, L.r[1] - north) < STRAP.near;
    X.strap = by ? X.strap + sec : 0;
    if (X.strap > STRAP.for) {
      X.person = "harnessed";
      L!.kind = "survivor";
    }
  } else if (X.person === "harnessed") {
    if (L?.free || (!L && R.cut)) X.person = "lost";
    else if (!L) {
      X.person = "aboard";
      F.load = CABIN + WEIGHS;
    }
  } else if (X.person === "aboard") {
    const home = X.places[P.to]!;
    const there = F.onGround && !F.wet && Math.hypot(...F.offsetTo(home.lat, home.lon)) < 25;
    X.still = there ? X.still + sec : 0;
    if (X.still > 1) {
      X.person = "safe";
      F.load = CABIN;
    }
  }
}
/** where its searchlight looks, in the flight's frame: at what hangs, else where the pilot looks */
function lookOf(c: CameraController, F: HeliRun["flight"]): Vec3 | null {
  const L = F.line;
  if (L && L.length > 3) {
    const l = Math.hypot(...L.r) || 1;
    return [L.r[0] / l, L.r[1] / l, L.r[2] / l];
  }
  const f = c.camAxesHome()?.[2];
  if (!f) return null;
  const A = bodyAxes(solarBody("earth")!, c.nowTime());
  return F.localOf([0, 1, 2].map((k) => f[0]! * A[k]![0]! + f[1]! * A[k]![1]! + f[2]! * A[k]![2]!) as Vec3) as Vec3;
}

function say(c: CameraController, X: HeliTaskFlown, e: TaskEvent) {
  if (e.kind === "step") {
    act(c, X);
    return void c.onPilotMessage?.(tr(e.say));
  }
  if (e.kind === "failed") return void c.onPilotMessage?.(tf("{0}: not this time — ⇧X begins it again", tr(X.task.title)));
  const best = heliTaskBests();
  const isBest = !(e.marks <= (best[X.task.id] ?? -1));
  if (isBest) {
    best[X.task.id] = e.marks;
    store.set(BEST_KEY, JSON.stringify(best));
  }
  c.onPilotMessage?.(tf("{0}: {1}/100", tr(X.task.title), e.marks) + (isBest ? ` · ${t("best")}` : ""));
  c.onHeliTaskDone?.(X.task.id, tr(X.task.title), e.marks);
}

/** What the HUD, `__bh` and TARS read of it; null: none. */
function heliTaskState(this: CameraController) {
  const X = this.heliTask;
  const F = this.flownHeli();
  if (!X || !F) return null;
  const r = X.run,
    n = X.task.steps.length,
    S = X.task.steps[r.step];
  const p = S?.at ? X.places[S.at] : null;
  return {
    ...{ id: X.task.id, kind: X.task.kind, title: tr(X.task.title), step: Math.min(r.step + 1, n), steps: n },
    ...{ say: S ? tr(S.say) : "", state: r.state, time: r.t, person: X.task.person ? X.person : null },
    dist: p ? Math.hypot(...F.offsetTo(p.lat, p.lon)) : null,
    ...{ marks: r.result?.marks ?? null, parts: r.result ? { ...r.result.parts } : null },
  };
}

/** Where the step leads (the HUD's cue, as a mission's): its name, its place [°], its height over the sea [m]. */
function heliTaskCue(this: CameraController): { name: string; lat: number; lon: number; alt: number } | null {
  const X = this.heliTask;
  const S = X?.run.state === "flown" ? X.task.steps[X.run.step] : null;
  if (!X || !S?.at) return null;
  // (not where they are while they are looked for: the area only)
  const p = X.places[S.at]!;
  const h = earthGround(p.lat, p.lon) ?? 0;
  return { name: tr(X.task.places[S.at]!.name), lat: p.lat / D, lon: p.lon / D, alt: Math.max(h - geoidN(p.lat, p.lon), 0) };
}

/** What stands on the ground for it (heli/hung.ts draws it): the one waiting, their raft, the painted pad. */
export interface HeliThing {
  id: HeliGearId;
  lat: number;
  lon: number;
  h: number;
  heading: number;
}
export function heliTaskThings(X: HeliTaskFlown | null | undefined): HeliThing[] {
  if (!X) return [];
  const out: ReturnType<typeof heliTaskThings> = [];
  const put = (id: HeliGearId, p: Place, heading: number) => {
    const h = earthGround(p.lat, p.lon);
    if (h !== null) out.push({ id, ...p, h, heading });
  };
  const P = X.task.person;
  if (P) {
    const waits = X.person === "waiting" || X.person === "found";
    if (P.on === "raft") put("heli-raft", X.places[P.at]!, 0.7);
    if (waits) put(P.on === "raft" ? "heli-castaway" : "heli-victim", X.places[P.at]!, 0.7);
  }
  if (X.task.pad && X.pad.h !== null) out.push({ id: "heli-pad", ...X.places[X.task.pad]!, h: X.pad.h, heading: X.at.heading });
  return out;
}
/** Where the one waiting burns an orange smoke — by day, seen —; where their lamp blinks — in the dark —; null: none. */
export const heliTaskSmokeAt = (X: HeliTaskFlown | null | undefined): Place | null => {
  const P = X?.task.person;
  return X && P && !P.dark && X.person === "found" ? X.places[P.at]! : null;
};
export const heliTaskLamp = (X: HeliTaskFlown | null | undefined): Place | null => {
  const P = X?.task.person;
  return X && P?.dark && (X.person === "waiting" || X.person === "found") ? X.places[P.at]! : null;
};
/** Our smoke's plume; null: none. */
export function heliTaskSmoke(c: CameraController): { p: Vec3; mid: Vec3; to: Vec3 } | null {
  const p = c.flownHeli() ? heliTaskSmokeAt(c.heliTask) : null;
  return p && smokeOver(c, p);
}
/** A smoke's plume at a place: its foot, its bend, its top (fixed to the Earth [m]), blown by the wind of the helicopter flown; null: its
 *  ground not known here. */
export function smokeOver(c: CameraController, p: Place): { p: Vec3; mid: Vec3; to: Vec3 } | null {
  const W = c.flownHeli()?.wind ?? [0, 0];
  const h = earthGround(p.lat, p.lon);
  if (h === null) return null;
  const E = Math.cos(p.lat) * R_MEAN;
  // (a light air at least: a plume, not a pole)
  const [we, wn] = [W[0]! + 1.6, W[1]! + 0.8];
  const on = (up: number, s: number): Vec3 =>
    geodeticToCart(WGS84_A, WGS84_F, p.lat + (2.5 + wn * s) / R_MEAN, p.lon + (2.5 + we * s) / E, h + up) as Vec3;
  return { p: on(0.2, 0), mid: on(11, 2.5), to: on(26, 12) };
}
/** The small lamp of one waiting in the dark, blinking (renderer's glares). */
function heliTaskGlares(this: CameraController, view: CameraController = this): { rel: Vec3; r: number; rgb: Vec3; small?: boolean }[] {
  const X = this.heliTask;
  const p = heliTaskLamp(X);
  if (!X || !p) return [];
  const E = earthView(view);
  const h = earthGround(p.lat, p.lon);
  if (!E || h === null || X.run.t % 1.4 > 0.35) return [];
  const q = geodeticToCart(WGS84_A, WGS84_F, p.lat, p.lon, h + 1.3);
  const rel = E.toCam(E.toHome([q[0] - E.p0[0]!, q[1] - E.p0[1]!, q[2] - E.p0[2]!]));
  return [{ rel, r: 0.12, rgb: [1, 0.93, 0.8], small: true }];
}

export function installHeliTask(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { heliTaskStart, heliTaskStop, heliTaskState, heliTaskCue, heliTaskGlares });
}
