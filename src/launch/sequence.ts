// A launch pad's moving parts and its countdown (docs/PLAN-NAVETTE-HELICOPTERES.md N5): the arms and the towers at their own rates, never
// through one another; a count made of events — a vehicle brings its own list, the clock, the holds and the recycles are the same for all.
// Pure: no clock of its own (the seconds are handed in), no text shown (the events name what is said; controller/launchpad.ts says it).
import { PAD_CLEAR, PAD_CLOSED, type PadPose } from "./parts";

/** how long each part takes from one end to the other [s]: the arms' as NASA gives them (access arm 15 s, hood 25 s); the rotating
 *  structure's, twenty minutes on the real pad, is brought to a minute and a half */
export const PAD_TIMES: Readonly<Record<keyof PadPose, number>> = { rss: 90, oaa: 15, hood: 25, gox: 22, vent: 1.1 };

const towards = (x: number, to: number, step: number) => (x < to ? Math.min(x + step, to) : Math.max(x - step, to));

/** The parts `dt` seconds on their way to `goal`: the oxygen vent's arm swings only with its hood up, the hood comes down only with its
 *  arm in place. The same object when nothing moves. */
export function movePad(p: PadPose, goal: PadPose, dt: number): PadPose {
  const step = (k: keyof PadPose) => dt / PAD_TIMES[k];
  const n = { ...p };
  n.rss = towards(p.rss, goal.rss, step("rss"));
  n.oaa = towards(p.oaa, goal.oaa, step("oaa"));
  n.vent = towards(p.vent, goal.vent, step("vent"));
  const up = goal.gox > 0 || p.gox > 0 ? 1 : goal.hood;
  n.hood = towards(p.hood, up, step("hood"));
  if (p.hood >= 1) n.gox = towards(p.gox, goal.gox, step("gox"));
  return (Object.keys(n) as (keyof PadPose)[]).every((k) => n[k] === p[k]) ? p : n;
}
export const padStill = (p: PadPose, goal: PadPose) => (Object.keys(p) as (keyof PadPose)[]).every((k) => p[k] === goal[k]);

/** what an event switches on or off at the pad — the deluge, the sparklers, the engines —, for the drawing, the sound and the flight */
export type PadCue = "deluge" | "sparks" | "engines" | "release";
export interface CountEvent {
  /** seconds to the lift-off (negative before it) */
  at: number;
  id: string;
  /** what the launch control says (an English text, its French in i18n) */
  say?: string;
  /** the pad's parts' goals from then on */
  pad?: Partial<PadPose>;
  cue?: PadCue;
  /** the count stops here by itself, until resumed */
  hold?: boolean;
}

/** The Shuttle's terminal count, from T−9 min (NASA's, its times: the arm 7 min 24 before, the hood 2 min 30, the ground's sequencer
 *  handing over at 31 s, the water at 16, the sparklers at 10, the main engines at 6.6). */
export const SHUTTLE_COUNT: readonly CountEvent[] = [
  { at: -540, id: "start", say: "T minus nine minutes and counting. The ground launch sequencer has started" },
  { at: -444, id: "arm", say: "Orbiter access arm retracting", pad: { oaa: 1 } },
  { at: -300, id: "apu", say: "Auxiliary power units: start" },
  { at: -235, id: "surfaces", say: "Aerosurfaces moved through their profile" },
  { at: -175, id: "lox", say: "Liquid oxygen tank coming to flight pressure" },
  { at: -150, id: "hood", say: "Oxygen vent hood raised", pad: { hood: 1, gox: 1 } },
  { at: -120, id: "visors", say: "Flight crew: close and lock your visors" },
  { at: -117, id: "lh2", say: "Liquid hydrogen tank coming to flight pressure" },
  { at: -50, id: "power", say: "The orbiter is on internal power" },
  { at: -31, id: "handover", say: "Go for auto sequence start: the orbiter's computers have the count" },
  { at: -16, id: "deluge", say: "Sound suppression water on", cue: "deluge" },
  { at: -10, id: "sparks", say: "Go for main engine start", cue: "sparks" },
  { at: -6.6, id: "engines", say: "Main engine start", cue: "engines" },
  { at: 0, id: "release", say: "Booster ignition — and lift-off", pad: { vent: 1 }, cue: "release" },
];

export interface Count {
  /** seconds to the lift-off (negative before it) */
  t: number;
  running: boolean;
  /** why it stopped: asked, or an event's own hold */
  held: string | null;
  events: readonly CountEvent[];
  /** the cues on so far */
  cues: ReadonlySet<PadCue>;
}
/** A count from `t` on: what came before it is done — its parts where they had been sent, its cues on. */
export function startCount(events: readonly CountEvent[], t = events[0]!.at): { count: Count; goal: Partial<PadPose> } {
  const past = events.filter((e) => e.at < t);
  return {
    count: { t, running: true, held: null, events, cues: new Set(past.flatMap((e) => (e.cue ? [e.cue] : []))) },
    goal: Object.assign({}, ...past.map((e) => e.pad ?? {})),
  };
}
/** The count `dt` seconds on: the events passed, in order. `stop` [s]: it holds by itself there (a vehicle that cannot go further yet). */
export function stepCount(c: Count, dt: number, stop: number | null = null): { count: Count; passed: CountEvent[] } {
  if (!c.running || dt <= 0) return { count: c, passed: [] };
  let to = c.t + dt;
  let held: string | null = null;
  if (stop !== null && c.t <= stop && to >= stop) (to = stop), (held = "stop");
  const due = c.events.filter((e) => e.at >= c.t && (held ? e.at <= to : e.at < to));
  const own = due.find((e) => e.hold);
  const passed = own ? due.slice(0, due.indexOf(own) + 1) : due;
  if (own) (to = own.at + 1e-6), (held = own.id);
  const cues = new Set(c.cues);
  for (const e of passed) if (e.cue) cues.add(e.cue);
  return { count: { ...c, t: to, running: !held, held, cues }, passed };
}
export const holdCount = (c: Count, why = "asked"): Count => ({ ...c, running: false, held: why });
export const resumeCount = (c: Count): Count => ({ ...c, running: true, held: null });

/** « T−08:59 », « T−00:31 », « T+00:04 » */
export function countClock(t: number): string {
  const s = Math.abs(t < 0 ? Math.ceil(-t) : Math.floor(t));
  return `T${t < 0 ? "−" : "+"}${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
export { PAD_CLEAR, PAD_CLOSED };
