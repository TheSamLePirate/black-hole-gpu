// The CameraController — the flown drone's race (PLAN-DRONE-SIM-AAA DS10; drone/race.ts the judge, drone/courses.ts the courses): a
// course set out on the Earth, the drone set down behind its start gate, the clock started at its line, its gates judged in order at
// every frame (the crossing's instant read between two frames: to the hundredth), its laps, the best kept on the local board and its
// ghost — the fastest lap flown here, played against the lap's own clock. The demonstration (drone/racepilot.ts) flies the course
// through the same radio as the player — four sticks, the Angle and arm switches —, a stick touched or ⌫ hands it back. The gates
// drawn (their models — drone/gate-model.ts —, the next one lit) and solid for the drone.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import type { CameraController } from "../controls";
import { courseById, DRONE_COURSES, placeCourse } from "../drone/courses";
import { type GateLook, gateColliders, gateMesh, ghostMesh } from "../drone/gate-model";
import type { DroneFlight } from "../drone/flight";
import {
  axesOfQuat,
  boardEnter,
  decodeTape,
  encodeTape,
  type GateFrame,
  gateFrame,
  GhostRecorder,
  type GhostTape,
  gapSign,
  ghostAt,
  quatOfAxes,
  type RaceCourse,
  type RaceEvent,
  RaceJudge,
  type RaceRecord,
  raceTime,
} from "../drone/race";
import { RacePilot } from "../drone/racepilot";
import { courseMedal } from "../game/challenges";
import { t, tf, tr } from "../i18n";
import type { Vec3 } from "../math/vec3";
import type { PilotInput } from "../pilot";
import type { ShipMeshId } from "../ship";
import { store } from "../util/storage";
import { type DroneRun, droneExtraSolids, earthGround } from "./droneflight";
import { earthView } from "./netcraft";

declare module "../controls" {
  interface CameraController {
    /** the race flown (null: none) */
    droneRace?: DroneRaceRun | null;
    droneRaceStart: typeof droneRaceStart;
    droneRaceStop: typeof droneRaceStop;
    droneRaceDemo: typeof droneRaceDemo;
    droneRaceState: typeof droneRaceState;
    droneRaceObjects: typeof droneRaceObjects;
  }
}

/** A race flown: its course, its gates on the ground (null until the ground under them is read), its judge, its clock [s of the
 *  drone's flight], the drone's place last frame, the demonstration flying it or not, the lap's ghost being recorded, the ghost
 *  played, what the last lap was against the best. */
export interface DroneRaceRun {
  course: RaceCourse;
  frames: GateFrame[] | null;
  judge: RaceJudge;
  t: number;
  prev: Vec3 | null;
  demo: RacePilot | null;
  rec: GhostRecorder | null;
  ghost: GhostTape | null;
  /** the last lap [s] and its difference from the best before it [s] (null: none yet) */
  last: number | null;
  delta: number | null;
  /** the laps flown by the demonstration (none goes on the board) */
  byDemo: boolean;
  /** the demonstration's throttle last frame [0, 1] (given to the pilot's when it lets go: no drop) */
  demoThr?: number;
  /** the gates missed so far (a lesson's marks read them) */
  misses: number;
}

/** A lesson's course (DS10b, controller/dronelesson.ts): its laps off the board, its ghost not kept. */
export const isLessonCourse = (id: string) => id.startsWith("lesson:");

const BOARD_KEY = "kerr.droneRaces";
/** a stick past this off its centre takes the controls back from the demonstration */
export const STICK_TOUCH = 0.05;
const ghostKey = (id: string) => `kerr.droneGhost.${id}`;

/** The local boards: the best laps by course, the fastest first. */
export function raceBoards(): Record<string, RaceRecord[]> {
  return store.getJSON<Record<string, RaceRecord[]>>(BOARD_KEY, {});
}

/** The ghost kept for a course (the fastest lap flown there), or null. */
export function keptGhost(id: string): GhostTape | null {
  const s = store.get(ghostKey(id));
  const g = s ? decodeTape(s) : null;
  return g && g.course === id ? g : null;
}

/** A fresh race of a course: the judge waiting at its start gate, the ghost kept. */
function freshRace(course: RaceCourse, prev?: DroneRaceRun | null): DroneRaceRun {
  return {
    course,
    frames: prev?.frames ?? null,
    judge: new RaceJudge(prev?.frames ?? [], course.laps, course.open),
    t: 0,
    prev: null,
    demo: prev?.demo ?? null,
    rec: null,
    // (the ghost this race flew kept over a relaunch — the browser's own may refuse to keep it)
    ghost: prev?.ghost ?? keptGhost(course.id),
    last: null,
    delta: null,
    byDemo: false,
    misses: 0,
  };
}

/** (DS10b) A course of the caller's set out where the drone is — a lesson's —, the clock waiting for its first gate. */
export function startCourse(c: CameraController, course: RaceCourse): void {
  // (its gates' solids: the flight's own, read from the race now — droneRaceStep)
  c.droneRace = freshRace(course);
}

/** The gates on the ground: each gate's frame over the ground's height under it (the world's — earthGround —); null while one is
 *  not read. */
function frameCourse(c: RaceCourse): GateFrame[] | null {
  const D = Math.PI / 180;
  const out: GateFrame[] = [];
  for (const g of c.gates) {
    const h = earthGround(g.lat * D, g.lon * D);
    if (h === null) return null;
    out.push(gateFrame(g, h));
  }
  return out;
}

function flown(c: CameraController): DroneRun | null {
  return c.flownDrone() ? (c.droneRun ?? null) : null;
}

/** A race begun on a course: the drone set down behind its start gate (disarmed, a fresh pack), the clock waiting for its line. */
function droneRaceStart(this: CameraController, id: string, lane = 0): string {
  const course = courseById(id);
  if (!course) return tf("No such course: {0}", id);
  const R = flown(this);
  if (!R) return t("Fly the drone first: a race is flown with it");
  const D = Math.PI / 180;
  // (DS10b: a lesson flown let go — a race is not one)
  if (this.droneLesson) this.droneLessonStop();
  // (DS11: a room's race — its pilots abreast, `lane` metres to the start's right: game/match.ts droneLane)
  const at = lane ? placeCourse(course.start, course.start.hdg, [], { along: 0, across: lane }).start : course.start;
  R.home = { lat: at.lat * D, lon: at.lon * D, heading: course.start.hdg * D };
  this.droneRace = freshRace(course);
  // (the relaunch puts it there: disarmed, a fresh pack, its timer at 0 — and starts the race again: droneRaceReset)
  this.droneRelaunch();
  return tf("{0}: through the start gate to start the clock — {1} laps", tr(course.title), course.laps);
}

/** The race let go: its gates gone, its demonstration with it. */
function droneRaceStop(this: CameraController): string {
  if (!this.droneRace) return t("No race");
  const R = this.droneRace;
  this.droneRace = null;
  if (this.droneRun) droneExtraSolids.delete(this.droneRun.flight);
  if (R.demo) handBack(this, R);
  return tf("Race left: {0}", tr(R.course.title));
}

/** The race started again (the drone set down again at its start — ⇧X): the judge waiting, the ghost kept, the demonstration on. */
export function droneRaceReset(c: CameraController): void {
  if (c.droneRace) c.droneRace = freshRace(c.droneRace.course, c.droneRace);
}

/** The demonstration on or off (flipped when not given): the course flown through the radio, its laps off the board. */
function droneRaceDemo(this: CameraController, on?: boolean): string {
  const R = this.droneRace;
  const D = flown(this);
  if (!R || !D) return t("No race: start one first");
  const want = on ?? !R.demo;
  if (want === !!R.demo) return want ? t("The demonstration flies the course") : t("You fly the course");
  if (want) {
    // (a photo drone's sticks are speeds its own pilot flies — drone/photo.ts —: the demonstration flies an FPV's)
    if (D.flight.nav) return t("The demonstration flies an FPV drone, not a photo drone");
    // (Betaflight's own rules: the arm switch on, the throttle low until it arms; in Angle)
    R.demo = new RacePilot(D.flight.fc.config);
    R.byDemo = true;
    return t("Demonstration: the course flown for you — touch a stick or ⌫ to take over");
  }
  handBack(this, R);
  return t("You fly the course");
}

/** The demonstration's sticks handed back: the throttle where it held it (no drop), the switches as they stand. */
function handBack(c: CameraController, R: DroneRaceRun) {
  R.demo = null;
  // (never armed by it: the throttle the player's, untouched)
  if (R.demoThr === undefined) return;
  const thr = Math.max(0, Math.min(1, R.demoThr));
  c.pilot.throttle = thr;
  // (this frame's radio too: it was written from the pilot's throttle before the demonstration let go)
  const D = c.droneRun;
  if (D) D.radio.throttle = 2 * thr - 1;
}

/** (droneStep, before the flight's frame) The demonstration's sticks into the radio — a stick the player moves, it lets go. */
export function droneRaceFly(c: CameraController, D: DroneRun, inp: PilotInput, dt: number): void {
  const R = c.droneRace;
  if (!R?.demo) return;
  // (a radio's sticks at rest read a hair off centre: a touch is past STICK_TOUCH)
  if (Math.max(Math.abs(inp.roll), Math.abs(inp.pitch), Math.abs(inp.yaw), Math.abs(inp.throttle)) > STICK_TOUCH) {
    handBack(c, R);
    c.onPilotMessage?.(t("Your controls: the demonstration let go"));
    return;
  }
  const F = D.flight;
  const r = D.radio;
  if (!F.fc.arming.armed) {
    // (armed first, the throttle down — whatever the keys left it at —, as a pilot does: the switch raised once Betaflight allows
    // it, lowered first if it was up when it would not: ARM_SWITCH, its rule that a switch up at a refusal be lowered again. The
    // sticks are the pad's, at rest — a touch hands back —; the Angle switch the pilot's own, RacePilot.fly's once armed)
    r.throttle = -1;
    const why = F.fc.arming.reasons();
    if (why.includes("ARM_SWITCH") && r.switches.arm) r.switches.arm = false;
    else r.switches.arm = why.every((x) => x === "ARM_SWITCH");
    return;
  }
  const fr = R.frames;
  if (!fr?.length) return;
  const k = R.judge.next;
  const g = F.geodetic();
  R.demo.fly(
    {
      p: F.position(),
      v: F.velocity(),
      axes: F.axes(),
      lat: g.lat,
      lon: g.lon,
      gate: fr[k]!,
      after: fr[(k + 1) % fr.length]!,
      agl: F.heightOverGround() ?? undefined,
    },
    dt,
    r,
  );
  R.demoThr = (r.throttle + 1) / 2;
}

/** (droneStep, after the flight's frame of `sec` seconds) The judge fed the drone's move, what happened said, the lap's ghost
 *  recorded, the best kept. */
export function droneRaceStep(c: CameraController, D: DroneRun, sec: number): void {
  const R = c.droneRace;
  if (!R || !(sec > 0)) return;
  // (its gates solid for the drone's flight — the one it flies now: a relaunch may have made it anew)
  if (!droneExtraSolids.has(D.flight)) droneExtraSolids.set(D.flight, (f, reach) => raceSolids(c, f, reach));
  if (!R.frames || R.judge.status === "wait") {
    // (the gates on the ground: read again while waiting — finer relief arriving —, fixed once the clock runs)
    const f = frameCourse(R.course);
    if (f && R.judge.status === "wait") {
      R.frames = f;
      R.judge = new RaceJudge(f, R.course.laps, R.course.open);
    }
  }
  const F = D.flight;
  const p = F.position();
  const t0 = R.t;
  R.t += sec;
  if (R.frames && R.prev) for (const e of R.judge.step(t0, R.prev, R.t, p)) onEvent(c, R, D, e, p);
  R.prev = p;
  if (R.rec && R.judge.status === "run") R.rec.add(R.t - R.judge.lapT, p, quatOfAxes(...F.axes()));
}

function onEvent(c: CameraController, R: DroneRaceRun, D: DroneRun, e: RaceEvent, p: Vec3) {
  const say = (s: string) => c.onPilotMessage?.(s);
  const q = quatOfAxes(...D.flight.axes());
  const N = R.course.gates.length;
  if (e.kind === "start") {
    // (its first sample the next frame's, the crossing's own a frame before it: within a frame of the line)
    R.rec = new GhostRecorder(R.course.id, R.frames![0]!.c);
    R.byDemo = !!R.demo;
    say(tf("Go — lap 1/{0}", R.course.laps));
    return;
  }
  if (e.kind === "miss") {
    R.misses++;
    say(missSaid(e, R.frames![e.gate]!, N));
    return;
  }
  if (e.kind === "lap") {
    const best = bestKept(R.course.id);
    R.delta = best === null ? null : e.time - best;
    R.last = e.time;
    // (the lap's ghost: its tape closed at the line; the fastest lap flown here kept)
    const tape = R.rec?.finish(e.time, e.time, p, q);
    R.rec = R.judge.status === "run" ? new GhostRecorder(R.course.id, R.frames![0]!.c) : null;
    if (tape && !isLessonCourse(R.course.id) && (!R.ghost || e.time < R.ghost.lap)) {
      R.ghost = tape;
      store.set(ghostKey(R.course.id), encodeTape(tape));
    }
    let rank = 0;
    // (the demonstration's laps — and a lap the demonstration flew part of — not on the board)
    if (!R.byDemo && !isLessonCourse(R.course.id)) {
      const all = raceBoards();
      const r = boardEnter(all[R.course.id] ?? [], { lap: e.time, at: new Date().toISOString(), craft: c.s.dronePreset });
      rank = r.rank;
      all[R.course.id] = r.board;
      store.set(BOARD_KEY, JSON.stringify(all));
    }
    R.byDemo = !!R.demo;
    say(lapSaid(e.lap, e.time, R.delta, R.course.par, rank));
    return;
  }
  if (e.kind === "finish") {
    const best = Math.min(...e.laps);
    say(tf("Finished: {0} — best lap {1}", raceTime(e.total), raceTime(best)));
  }
}

/** What a gate missed says: which, by how much past its frame [m, a tenth], on which side — the side it is farthest out of. */
export function missSaid(e: Extract<RaceEvent, { kind: "miss" }>, G: GateFrame, N: number): string {
  const ax = Math.abs(e.across) - G.w / 2,
    ay = Math.abs(e.up) - G.h / 2;
  const way = ax > ay ? (e.across > 0 ? t("right") : t("left")) : e.up > 0 ? t("high") : t("low");
  return tf("Gate {0}/{1} missed · {2} m {3} — turn back for it", e.gate + 1, N, Math.max(ax, ay).toFixed(1), way);
}

/** What a lap says: its time, against the best before it (+ slower, − faster), its medal against the course's par, its rank on the
 *  board (0: not on it). */
export function lapSaid(lap: number, time: number, delta: number | null, par: number, rank: number): string {
  const medal = courseMedal(time, par);
  const d = delta === null ? "" : ` (${gapSign(delta)}${raceTime(Math.abs(delta))})`;
  const m = medal ? ` · ${t(medal === "gold" ? "GOLD" : medal === "silver" ? "SILVER" : "BRONZE")}` : "";
  const rk = rank ? ` · ${tf("#{0} on the board", rank)}` : "";
  return `${tf("Lap {0}: {1}", lap, raceTime(time))}${d}${m}${rk}`;
}

/** The best lap on the board for a course [s] — or the ghost's, the demonstration's included — null: none flown. */
function bestKept(id: string): number | null {
  const b = raceBoards()[id]?.[0]?.lap;
  const g = keptGhost(id)?.lap;
  const xs = [b, g].filter((x): x is number => typeof x === "number");
  return xs.length ? Math.min(...xs) : null;
}

/** What the OSD and `__bh.drone` read of the race: its course, its status, its lap and laps, the lap's clock, the best, the last
 *  lap against the best before it, the gate to pass, the demonstration; null: no race. */
export interface DroneRaceState {
  course: string;
  title: string;
  status: "wait" | "run" | "done";
  lap: number;
  laps: number;
  clock: number;
  best: number | null;
  last: number | null;
  delta: number | null;
  gate: number;
  gates: number;
  demo: boolean;
  /** the gates on the ground yet (the ground under them read) */
  ready: boolean;
  /** the ghost's place now (ECEF [m]) — null: no ghost, or not running */
  ghost: Vec3 | null;
  lapTimes: number[];
}

function droneRaceState(this: CameraController): DroneRaceState | null {
  const R = this.droneRace;
  if (!R) return null;
  const J = R.judge;
  const best = [J.bestLap(), bestKept(R.course.id)].filter((x): x is number => x !== null);
  return {
    course: R.course.id,
    title: tr(R.course.title),
    status: J.status,
    lap: Math.min(J.laps.length + (J.status === "done" ? 0 : 1), R.course.laps),
    laps: R.course.laps,
    clock: J.lapClock(R.t),
    best: best.length ? Math.min(...best) : null,
    last: R.last,
    delta: R.delta,
    gate: J.next,
    gates: R.course.gates.length,
    demo: !!R.demo,
    ready: !!R.frames,
    ghost: ghostPose(R)?.p ?? null,
    lapTimes: [...J.laps],
  };
}

/** The ghost's pose now: while the clock runs, the kept lap at the lap's clock. */
function ghostPose(R: DroneRaceRun) {
  if (!R.ghost || R.judge.status !== "run") return null;
  return ghostAt(R.ghost, R.judge.lapClock(R.t));
}

/** what the race asks of the craft's pass: its dynamic meshes (ship.ts setDynamicMesh) */
export interface RaceMeshes {
  hasDynamic(key: string): boolean;
  setDynamicMesh(key: string, verts: Float32Array, idx: Uint32Array): void;
}

/** The race's objects about the view: its gates (the next one lit, the start chequered) and its ghost — their mesh's key as their
 *  id, their origin and axes on the view's camera (x left, y up, z the way through or the nose). */
function droneRaceObjects(this: CameraController, view: CameraController, meshes: RaceMeshes) {
  const R = this.droneRace;
  const out: { id: ShipMeshId; rel: Vec3; axes: [Vec3, Vec3, Vec3]; hidden: boolean; far: boolean }[] = [];
  const E = R?.frames ? earthView(view) : null;
  if (!R?.frames || !E) return out;
  const cam = (v: readonly number[]) => E.toCam(E.toHome(v as Vec3));
  const rel = (p: readonly number[]) => cam([p[0]! - E.p0[0]!, p[1]! - E.p0[1]!, p[2]! - E.p0[2]!]);
  R.frames.forEach((G, i) => {
    const look: GateLook = i === R.judge.next && R.judge.status !== "done" ? "next" : i === 0 ? "start" : "gate";
    const key = `race:${R.course.id}:${i}:${look}`;
    if (!meshes.hasDynamic(key)) {
      const m = gateMesh(G.w, G.h, G.agl, look);
      meshes.setDynamicMesh(key, m.verts, m.idx);
    }
    out.push({
      id: key as ShipMeshId,
      rel: rel(G.c),
      axes: [cam(G.r.map((x) => -x)), cam(G.u), cam(G.n)],
      hidden: false,
      far: true,
    });
  });
  const P = ghostPose(R);
  const af = this.droneRun?.flight.af;
  if (P && af) {
    const key = `gis:race-ghost:${af.id}`;
    if (!meshes.hasDynamic(key)) {
      const m = ghostMesh(af);
      meshes.setDynamicMesh(key, m.verts, m.idx);
    }
    const [f, l, u] = axesOfQuat(P.q);
    out.push({ id: key as ShipMeshId, rel: rel(P.p), axes: [cam(l), cam(u), cam(f)], hidden: false, far: true });
  }
  return out;
}

/** The race's gates as the drone's solids (flight.collect): those within reach of it, in its flight's frame. */
export function raceSolids(c: CameraController, f: DroneFlight, reach: number) {
  const fr = c.droneRace?.frames;
  if (!fr) return [];
  const p = f.position();
  const near = fr.filter((G) => Math.hypot(G.c[0] - p[0], G.c[1] - p[1], G.c[2] - p[2]) < reach + G.w + G.agl + 2);
  return near.length ? gateColliders(near, f.anchor) : [];
}

/** The courses as a list for the panel, `__bh` and TARS: their id, title, place, laps, gates, par, the best kept. */
export function raceCourses() {
  const B = raceBoards();
  return DRONE_COURSES.map((c) => ({
    id: c.id,
    title: tr(c.title),
    place: tr(c.place),
    brief: tr(c.brief),
    laps: c.laps,
    gates: c.gates.length,
    par: c.par,
    best: B[c.id]?.[0]?.lap ?? null,
    board: B[c.id] ?? [],
    ghost: keptGhost(c.id)?.lap ?? null,
  }));
}

export function installDroneRace(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { droneRaceStart, droneRaceStop, droneRaceDemo, droneRaceState, droneRaceObjects });
}
