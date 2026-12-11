// The CameraController — the flown drone's lessons and graded challenges (PLAN-DRONE-SIM-AAA DS10; drone/lessons.ts the steps and the
// marks): begun where the drone is — set down there, disarmed, a fresh pack —, its gates (a course of its own, judged as a race's:
// controller/dronerace.ts) set out round it, then flown without a pause: each step said and shown on the OSD, judged on the live
// flight each frame, the next said at once; at its end its marks out of 100 and their parts, the best kept.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import type { CameraController } from "../controls";
import { padMesh } from "../drone/gate-model";
import { DRONE_LESSONS, type DroneLesson, type LessonEvent, LessonRun, lessonById, lessonGates } from "../drone/lessons";
import { type GateFrame, gateFrame } from "../drone/race";
import { t, tf, tr } from "../i18n";
import type { Vec3 } from "../math/vec3";
import type { ShipMeshId } from "../ship";
import { store } from "../util/storage";
import { type DroneRun, earthGround } from "./droneflight";
import { type RaceMeshes, startCourse } from "./dronerace";
import { earthView } from "./netcraft";

declare module "../controls" {
  interface CameraController {
    /** the lesson flown (null: none) */
    droneLesson?: DroneLessonRun | null;
    droneLessonStart: typeof droneLessonStart;
    droneLessonStop: typeof droneLessonStop;
    droneLessonState: typeof droneLessonState;
    droneLessonObjects: typeof droneLessonObjects;
  }
}

const D = Math.PI / 180;
const R_MEAN = 6_371_008.8;
const BEST_KEY = "kerr.droneLessons";

/** A lesson flown: its lesson and its run, where it began (geodetic [°], heading [° true]), its pad's place [m east, north], the
 *  ground under the drone last frame and its climb then (its touch's sink read from them), its strikes when it began. */
export interface DroneLessonRun {
  lesson: DroneLesson;
  run: LessonRun;
  at: { lat: number; lon: number; hdg: number };
  pad: [number, number] | null;
  wasGround: boolean;
  lastClimb: number;
  touchSink: number | null;
  hits0: number;
  /** its pad's frame on the ground (null until that ground is read) */
  padFrame: GateFrame | null;
}

/** The best marks kept by lesson. */
export function lessonBests(): Record<string, number> {
  return store.getJSON<Record<string, number>>(BEST_KEY, {});
}

/** A lesson begun where the drone is: set down there, disarmed, a fresh pack; its gates round it; its first step said. */
function droneLessonStart(this: CameraController, id: string): string {
  const L = lessonById(id);
  if (!L) return tf("No such lesson: {0}", id);
  const R = this.flownDrone() ? this.droneRun : null;
  if (!R) return t("Fly the drone first: a lesson is flown with it");
  if (R.flight.nav) return t("The lessons fly an FPV drone, not a photo drone");
  if (this.droneRace) this.droneRaceStop();
  this.droneLesson = null;
  const g = R.flight.geodetic();
  const [f] = R.flight.localAxes();
  const heading = Math.atan2(f[0], f[1]);
  R.home = { lat: g.lat, lon: g.lon, heading };
  this.droneRelaunch();
  const at = { lat: g.lat / D, lon: g.lon / D, hdg: (((heading / D) % 360) + 360) % 360 };
  if (L.course)
    startCourse(this, {
      id: `lesson:${L.id}`,
      title: L.title,
      place: { fr: "ici", en: "here" },
      brief: L.brief,
      gates: lessonGates(L, at),
      laps: 1,
      par: 0,
      start: at,
      open: L.course.open,
    });
  const h = at.hdg * D;
  const pad: [number, number] | null = L.pad
    ? [L.pad.along * Math.sin(h) + L.pad.across * Math.cos(h), L.pad.along * Math.cos(h) - L.pad.across * Math.sin(h)]
    : null;
  this.droneLesson = {
    lesson: L,
    run: new LessonRun(L, pad),
    at,
    pad,
    wasGround: true,
    lastClimb: 0,
    touchSink: null,
    hits0: R.flight.hits.count,
    padFrame: null,
  };
  return `${tr(L.title)} — ${tr(L.steps[0]!.say)}`;
}

/** The lesson let go (its gates with it). */
function droneLessonStop(this: CameraController): string {
  const L = this.droneLesson;
  if (!L) return t("No lesson");
  this.droneLesson = null;
  if (this.droneRace?.course.id.startsWith("lesson:")) this.droneRaceStop();
  return tf("Lesson left: {0}", tr(L.lesson.title));
}

/** (droneStep, after the flight's frame of `sec` seconds and the race's) The lesson's sample, its steps judged, what happened said. */
export function droneLessonStep(c: CameraController, D0: DroneRun, sec: number): void {
  const L = c.droneLesson;
  if (!L || !(sec > 0)) return;
  const F = D0.flight;
  const A = F.fc.arming;
  const g = F.geodetic();
  const v = F.state.v;
  const [fw, lf, up] = D0.view.axes;
  // (its touch: the ground met this frame, the sink it came down at)
  if (F.onGround && !L.wasGround) L.touchSink = Math.max(0, -L.lastClimb);
  L.wasGround = F.onGround;
  L.lastClimb = v[2]!;
  const race = c.droneRace?.course.id === `lesson:${L.lesson.id}` ? c.droneRace : null;
  const ev = L.run.stepWith({
    dt: sec,
    armed: A.armed,
    onGround: F.onGround,
    agl: F.heightOverGround() ?? 0,
    east: (g.lon / D - L.at.lon) * D * R_MEAN * Math.cos(L.at.lat * D),
    north: (g.lat / D - L.at.lat) * D * R_MEAN,
    groundMs: Math.hypot(v[0]!, v[1]!),
    climbMs: v[2]!,
    rollDeg: Math.atan2(lf[2], up[2]) / D,
    pitchDeg: Math.asin(Math.max(-1, Math.min(1, fw[2]))) / D,
    rollRateDps: F.state.w[0]! / D,
    mode: A.crashFlip ? "turtle" : A.angleMode ? "angle" : A.horizonMode ? "horizon" : "acro",
    gates: race?.judge.splits.length ?? 0,
    courseDone: race?.judge.status === "done",
    courseTime: race?.judge.laps[0] ?? null,
    missed: race?.misses ?? 0,
    hits: F.hits.count - L.hits0,
    touchSink: L.touchSink,
  });
  for (const e of ev) say(c, L, e);
}

function say(c: CameraController, L: DroneLessonRun, e: LessonEvent) {
  if (e.kind === "step") {
    c.onPilotMessage?.(tr(e.say));
    return;
  }
  const best = lessonBests();
  const isBest = !(e.marks <= (best[L.lesson.id] ?? -1));
  if (isBest) {
    best[L.lesson.id] = e.marks;
    store.set(BEST_KEY, JSON.stringify(best));
  }
  const said = tf("{0}: {1}/100", tr(L.lesson.title), e.marks) + (isBest ? ` · ${t("best")}` : "");
  c.onPilotMessage?.(said);
}

/** What the OSD and __bh read of the lesson: its id, title, step (1…) of its steps, what it asks now, done, its marks and parts. */
export interface DroneLessonState {
  id: string;
  title: string;
  step: number;
  steps: number;
  say: string;
  done: boolean;
  marks: number | null;
  parts: Record<string, number> | null;
}

function droneLessonState(this: CameraController): DroneLessonState | null {
  const L = this.droneLesson;
  if (!L) return null;
  const r = L.run;
  const n = L.lesson.steps.length;
  return {
    id: L.lesson.id,
    title: tr(L.lesson.title),
    step: Math.min(r.step + 1, n),
    steps: n,
    say: r.done ? "" : tr(L.lesson.steps[r.step]!.say),
    done: r.done,
    marks: r.result?.marks ?? null,
    parts: r.result ? { ...r.result.parts } : null,
  };
}

/** (droneRelaunch — ⇧X —) The lesson begun again where it began: its first step, its marks' records cleared. */
export function droneLessonReset(c: CameraController): void {
  const L = c.droneLesson;
  if (!L) return;
  L.run = new LessonRun(L.lesson, L.pad);
  L.wasGround = true;
  L.lastClimb = 0;
  L.touchSink = null;
  L.hits0 = c.droneRun?.flight.hits.count ?? 0;
  const said = tf("{0} — {1}", tr(L.lesson.title), tr(L.lesson.steps[0]!.say));
  c.onPilotMessage?.(said);
}

/** The lessons as a list for the panel, __bh and TARS. */
export function droneLessons() {
  const B = lessonBests();
  return DRONE_LESSONS.map((l) => ({
    id: l.id,
    title: tr(l.title),
    brief: tr(l.brief),
    mode: l.mode,
    steps: l.steps.length,
    graded: !!l.pad,
    best: B[l.id] ?? null,
  }));
}

/** The lesson's objects about the view: its landing pad, on the ground where it lies (none until that ground is read). */
function droneLessonObjects(this: CameraController, view: CameraController, meshes: RaceMeshes) {
  const L = this.droneLesson;
  const P = L?.lesson.pad;
  const out: { id: ShipMeshId; rel: Vec3; axes: [Vec3, Vec3, Vec3]; hidden: boolean; far: boolean }[] = [];
  if (!L || !P || !L.pad) return out;
  const E = earthView(view);
  if (!E) return out;
  if (!L.padFrame) {
    const lat = L.at.lat + L.pad[1] / (R_MEAN * D),
      lon = L.at.lon + L.pad[0] / (R_MEAN * D * Math.cos(L.at.lat * D));
    const h = earthGround(lat * D, lon * D);
    if (h === null) return out;
    L.padFrame = gateFrame({ lat, lon, agl: 0, hdg: L.at.hdg, w: 2 * P.r, h: 2 * P.r }, h);
  }
  const G = L.padFrame;
  const key = `lesson:pad:${P.r}`;
  if (!meshes.hasDynamic(key)) {
    const m = padMesh(P.r);
    meshes.setDynamicMesh(key, m.verts, m.idx);
  }
  const cam = (v: readonly number[]) => E.toCam(E.toHome(v as Vec3));
  out.push({
    id: key as ShipMeshId,
    rel: cam([G.c[0] - E.p0[0]!, G.c[1] - E.p0[1]!, G.c[2] - E.p0[2]!]),
    axes: [cam(G.r.map((x) => -x)), cam(G.u), cam(G.n)],
    hidden: false,
    far: true,
  });
  return out;
}

export function installDroneLesson(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { droneLessonStart, droneLessonStop, droneLessonState, droneLessonObjects });
}
