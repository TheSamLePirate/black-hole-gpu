// The crew's orders to a drone, and to a pilot on foot, carried out (docs/PLAN-CREW-TOUS-APPAREILS.md L4; net/crewcmd-local.ts the catalogue):
// each through the game's own tool — TARS's —, then judged by what the drone or the walker does now: « ✓ » only when it is so. In the
// simulator only.
import type { Args } from "../ai/tool-schema";
import type { LOCAL_ACTS } from "../net/crewcmd-local";
import { DRONE_LESSONS } from "../drone/lessons";
import { DRONE_COURSES } from "../drone/courses";
import { droneApi } from "../drone/api";
import type { CameraController } from "../controls";
import { readResult } from "./crew-answer";
import type { ExecCtx } from "./crew-exec";

type Drone = NonNullable<ReturnType<ReturnType<typeof droneApi>["state"]>>;
const stateOf = (c: CameraController) => {
  const s = droneApi(c).state();
  return s?.flown ? s : null;
};
/** `say`: what is said when it is done, in the console's language — the game's own line is in the pilot's, a title in it untranslatable */
const ask = async (x: ExecCtx, args: Args, done: (d: Drone, c: CameraController) => boolean, say?: { fr: string; en: string }) => {
  const r = await x.tool("drone", args);
  const d = stateOf(x.camera);
  return d && done(d, x.camera) ? (say?.[x.lang] ?? r) : { ok: false, note: readResult(r).line };
};
const DONE = { fr: "✓", en: "✓" };
/** its arm switch as asked: Betaflight arms at its next loop, or says why not at once */
const willArm = (c: CameraController) => {
  const R = c.droneRun;
  const why = R?.flight.fc.arming.reasons().filter((k) => k !== "ARM_SWITCH") ?? ["none"];
  return !!R?.radio.switches.arm && (R.flight.fc.arming.armed || !why.length);
};

export const LOCAL_RUN: Record<keyof typeof LOCAL_ACTS, (a: Args, x: ExecCtx) => unknown | Promise<unknown>> = {
  "dr.arm": (a, x) => ask(x, { action: "arm", on: a.on }, (_d, c) => (a.on ? willArm(c) : !c.droneRun!.radio.switches.arm)),
  "dr.mode": (a, x) =>
    // (the demonstration has the switches: set back by it at the next frame)
    stateOf(x.camera)?.race?.demo
      ? {
          ok: false,
          note: x.lang === "fr" ? "La démonstration tient le mode : l’arrêter d’abord" : "The demonstration holds the mode: stop it first",
        }
      : ask(x, { action: "mode", mode: a.mode }, (d) => (d.photo ? d.photo.mode : d.mode) === a.mode, DONE),
  "dr.hold": (a, x) => ask(x, { action: "althold", on: a.on }, (d) => d.altHold?.switch === a.on),
  "dr.turtle": (a, x) => ask(x, { action: "turtle", on: a.on }, (_d, c) => !!c.droneRun?.radio.switches.crashflip === a.on),
  "dr.gimbal": (a, x) => ask(x, { action: "gimbal", deg: a.deg }, (d) => !!d.photo && Math.abs(d.photo.gimbalDeg - Number(a.deg)) < 1),
  "dr.relaunch": (_a, x) => ask(x, { action: "relaunch" }, (d) => !d.armed && d.battery.usedMah < 1),
  "dr.race": (a, x) => {
    const R = DRONE_COURSES.find((q) => q.id === a.id);
    return ask(
      x,
      { action: "race", course: a.id },
      (d) => d.race?.course === a.id,
      R && {
        fr: `${R.title.fr}, ${R.laps} tours — la porte de départ lance le chrono`,
        en: `${R.title.en}, ${R.laps} laps — the start gate starts the clock`,
      },
    );
  },
  "dr.raceStop": (_a, x) => ask(x, { action: "race_stop" }, (d) => !d.race, DONE),
  "dr.demo": (a, x) => ask(x, { action: "demo", on: a.on }, (d) => d.race?.demo === a.on),
  "dr.lesson": async (a, x) => {
    const r = await ask(x, { action: "lesson", lesson: a.id }, (d) => d.lesson?.id === a.id);
    // (its words are pairs, not the dictionaries': said in the console's language here)
    const L = stateOf(x.camera)?.lesson?.id === a.id ? DRONE_LESSONS.find((q) => q.id === a.id) : null;
    return L ? `${L.title[x.lang]} — ${L.steps[0]!.say[x.lang]}` : r;
  },
  "dr.lessonStop": (_a, x) => ask(x, { action: "lesson_stop" }, (d) => !d.lesson, DONE),
  "foot.out": (_a, x) => out(x),
  "foot.board": (_a, x) => {
    const w = x.camera.character;
    if (!w.active) return { ok: false, note: "Not on foot" };
    const no = w.board();
    return no ? { ok: false, note: no } : "✓";
  },
};
function out(x: ExecCtx) {
  const w = x.camera.character;
  if (w.active) return "Already so";
  const no = w.disembark();
  return no ? { ok: false, note: no } : "✓";
}

/** What a console asks once (its panel « Courses · leçons »): the race courses and the lessons, in both languages, their bests. */
export function crewDrone(c: CameraController) {
  const D = droneApi(c);
  const best = Object.fromEntries(D.races().map((r) => [r.id, r.best]));
  const marks = Object.fromEntries(D.lessons().map((l) => [l.id, l.best]));
  return {
    races: DRONE_COURSES.map((r) => ({
      id: r.id,
      l: r.title,
      about: r.place,
      laps: r.laps,
      gates: r.gates.length,
      best: best[r.id] ?? null,
    })),
    lessons: DRONE_LESSONS.map((l) => ({ id: l.id, l: l.title, about: l.brief, best: marks[l.id] ?? null })),
  };
}
