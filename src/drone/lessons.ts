// The drone's lessons and graded challenges (PLAN-DRONE-SIM-AAA DS10, « leçons sans arrêter le vol et défis notés »): flown where the
// drone is, the flight never paused — each step an instruction on the OSD, judged on the live flight, the next one said as soon as it
// is done —, the gates a lesson flies through set out round the drone (a race course of its own, drone/race.ts judging them), and the
// lesson marked at its end out of 100 (its parts said). Pure: the controller (controller/dronerace.ts) feeds a sample each frame.

import type { Text } from "../i18n";
import { placeCourse } from "./courses";
import type { RaceGate } from "./race";

export type DroneLessonId = "hover" | "square" | "slalom" | "flip" | "land";

/** What a lesson reads of the drone each frame. Places are metres from where the lesson began (east, north, and up over its ground
 *  there), the drone's own figures as its OSD and __bh give them. */
export interface LessonSample {
  /** the frame's length [s] */
  dt: number;
  armed: boolean;
  onGround: boolean;
  /** height over the ground under it [m] */
  agl: number;
  east: number;
  north: number;
  groundMs: number;
  climbMs: number;
  rollDeg: number;
  pitchDeg: number;
  /** its body's roll rate [°/s] (a flip's turn counted from it) */
  rollRateDps: number;
  mode: "angle" | "horizon" | "acro" | "turtle";
  /** the gates passed and the laps flown in its course (0 without one), the course finished */
  gates: number;
  courseDone: boolean;
  courseTime: number | null;
  missed: number;
  /** its strikes so far */
  hits: number;
  /** its sink at its last touch of the ground [m/s] (null: none yet) */
  touchSink: number | null;
}

/** A step: its instruction, what ends it — a condition held a while —, what the step's marks read. */
interface StepDef {
  say: Text;
  until: (s: LessonSample, r: LessonRun) => boolean;
  holdS?: number;
}

export interface DroneLesson {
  id: DroneLessonId;
  title: Text;
  brief: Text;
  /** the mode it is flown in (said at its start; the pilot sets it) */
  mode: "angle" | "horizon" | "acro";
  /** its gates, round where it began: along its heading and across to its right [m], the way they are flown [° from its heading],
   *  their centre's height over the ground [m]; open: flown once from the first to the last (else a lap back through the first) */
  course?: { gates: { along: number; across: number; turn: number; agl: number; w: number }[]; open: boolean };
  /** a pad to land on: along, across [m] from where it began, its radius [m] */
  pad?: { along: number; across: number; r: number };
  steps: StepDef[];
  /** its marks at its end (0 … 100) and their parts */
  marks: (r: LessonRun) => { marks: number; parts: Record<string, number> };
}

/** 1 at `good` or better, 0 at `bad` or worse, straight between. */
export const lerpMark = (x: number, good: number, bad: number) => Math.max(0, Math.min(1, (bad - x) / (bad - good)));

const near = (s: LessonSample) => Math.hypot(s.east, s.north);

export const DRONE_LESSONS: readonly DroneLesson[] = [
  {
    id: "hover",
    title: { fr: "Décoller et tenir sa place", en: "Take off and hold your place" },
    brief: {
      fr: "En Angle : armer, monter à 2 m, tenir sa place 8 s à 1,5 m près, se poser en douceur, désarmer.",
      en: "In Angle: arm, climb to 2 m, hold your place 8 s within 1.5 m, land softly, disarm.",
    },
    mode: "angle",
    steps: [
      {
        say: { fr: "Armez (U, ou A à la manette), en Angle", en: "Arm (U, or A on the pad), in Angle" },
        until: (s) => s.armed && s.mode === "angle",
      },
      { say: { fr: "Montez à 2 m", en: "Climb to 2 m" }, until: (s) => Math.abs(s.agl - 2) < 0.5, holdS: 2 },
      {
        say: { fr: "Tenez votre place : 2 m, à 1,5 m du départ, 8 s", en: "Hold your place: 2 m up, within 1.5 m of the start, 8 s" },
        until: (s) => near(s) < 1.5 && Math.abs(s.agl - 2) < 0.7,
        holdS: 8,
      },
      { say: { fr: "Posez-le en douceur", en: "Land it softly" }, until: (s) => s.onGround && s.touchSink !== null },
      { say: { fr: "Désarmez", en: "Disarm" }, until: (s) => !s.armed },
    ],
    marks: (r) => {
      const parts = {
        place: Math.round(60 * lerpMark(r.holdRms, 0.3, 1.5)),
        touch: Math.round(40 * lerpMark(r.touchSink ?? 9, 0.5, 2)),
      };
      return { marks: parts.place + parts.touch, parts };
    },
  },
  {
    id: "square",
    title: { fr: "Le carré", en: "The square" },
    brief: {
      fr: "En Angle : quatre portes en carré de 12 m autour du départ, dans l'ordre, et retour par la première.",
      en: "In Angle: four gates on a 12 m square round the start, in order, and back through the first.",
    },
    mode: "angle",
    course: {
      open: false,
      gates: [
        { along: 6, across: 0, turn: 0, agl: 1.8, w: 2 },
        { along: 12, across: 6, turn: 90, agl: 1.8, w: 2 },
        { along: 6, across: 12, turn: 180, agl: 1.8, w: 2 },
        { along: 0, across: 6, turn: 270, agl: 1.8, w: 2 },
      ],
    },
    steps: [
      { say: { fr: "Armez, en Angle, et décollez", en: "Arm, in Angle, and take off" }, until: (s) => s.armed && s.agl > 0.8 },
      {
        say: {
          fr: "Passez les quatre portes, la verte d'abord, et revenez par la première",
          en: "Through the four gates, the green one first, and back through the first",
        },
        until: (s) => s.courseDone,
      },
    ],
    marks: (r) => {
      const t = r.courseTime ?? 99;
      const parts = { time: Math.round(70 * lerpMark(t, 14, 45)), clean: Math.round(30 * lerpMark(r.missed + 2 * r.hits, 0, 3)) };
      return { marks: parts.time + parts.clean, parts };
    },
  },
  {
    id: "slalom",
    title: { fr: "Le slalom en Horizon", en: "The slalom in Horizon" },
    brief: {
      fr: "En Horizon : cinq portes en zigzag droit devant, à 3 m de part et d'autre de l'axe.",
      en: "In Horizon: five gates zigzagging straight ahead, 3 m either side of the line.",
    },
    mode: "horizon",
    course: {
      open: true,
      gates: [8, 16, 24, 32, 40].map((along, i) => ({ along, across: i % 2 ? 3 : -3, turn: 0, agl: 2, w: 2 })),
    },
    steps: [
      {
        say: { fr: "Passez en Horizon (F), armez, décollez", en: "Horizon (F), arm, take off" },
        until: (s) => s.armed && s.mode === "horizon" && s.agl > 0.8,
      },
      { say: { fr: "Les cinq portes, en zigzag", en: "The five gates, zigzagging" }, until: (s) => s.courseDone },
    ],
    marks: (r) => {
      const t = r.courseTime ?? 99;
      const parts = { time: Math.round(70 * lerpMark(t, 9, 30)), clean: Math.round(30 * lerpMark(r.missed + 2 * r.hits, 0, 3)) };
      return { marks: parts.time + parts.clean, parts };
    },
  },
  {
    id: "flip",
    title: { fr: "Le premier flip", en: "The first flip" },
    brief: {
      fr: "Monter à 10 m en Angle, passer en Acro, un tonneau complet d'un coup de manche, puis revenir à plat.",
      en: "Climb to 10 m in Angle, switch to Acro, a whole roll in one stick, then back level.",
    },
    mode: "acro",
    steps: [
      { say: { fr: "Armez et montez à 10 m", en: "Arm and climb to 10 m" }, until: (s) => s.armed && s.agl > 8, holdS: 1 },
      { say: { fr: "Passez en Acro (F)", en: "Switch to Acro (F)" }, until: (s) => s.mode === "acro" },
      {
        say: {
          fr: "Un peu de gaz, puis le manche de roulis à fond : un tour complet",
          en: "A little throttle, then the roll stick full over: a whole turn",
        },
        until: (_s, r) => Math.abs(r.rollTurn) >= 330,
      },
      {
        say: { fr: "À plat : roulis et tangage au neutre", en: "Level: roll and pitch centred" },
        until: (s) => Math.abs(s.rollDeg) < 12 && Math.abs(s.pitchDeg) < 12,
        holdS: 1,
      },
    ],
    marks: (r) => {
      const parts = {
        quick: Math.round(40 * lerpMark(r.flipS ?? 9, 0.6, 2.5)),
        height: Math.round(40 * lerpMark(r.flipLoss ?? 99, 1, 6)),
        recover: Math.round(20 * lerpMark(r.recoverS ?? 9, 0.8, 4)),
      };
      return { marks: parts.quick + parts.height + parts.recover, parts };
    },
  },
  {
    id: "land",
    title: { fr: "Se poser sur la cible", en: "Land on the pad" },
    brief: {
      fr: "Défi noté : décoller, rejoindre la cible à 12 m devant et s'y poser — au centre, en douceur, sans glisser.",
      en: "A graded challenge: take off, reach the pad 12 m ahead and land on it — on its centre, softly, not sliding.",
    },
    mode: "angle",
    pad: { along: 12, across: 0, r: 1 },
    steps: [
      { say: { fr: "Armez et décollez", en: "Arm and take off" }, until: (s) => s.armed && s.agl > 1 },
      {
        say: { fr: "Posez-vous sur la cible, 12 m devant", en: "Land on the pad, 12 m ahead" },
        until: (s) => s.onGround && s.touchSink !== null,
      },
    ],
    marks: (r) => {
      const parts = {
        spot: Math.round(50 * lerpMark(r.padDist ?? 99, 0.3, 4)),
        soft: Math.round(30 * lerpMark(r.touchSink ?? 9, 0.5, 2)),
        still: Math.round(20 * lerpMark(r.touchDrift ?? 9, 0.3, 2)),
      };
      return { marks: parts.spot + parts.soft + parts.still, parts };
    },
  },
];

export const lessonById = (id: string) => DRONE_LESSONS.find((l) => l.id === id) ?? null;

export type LessonEvent = { kind: "step"; index: number; say: Text } | { kind: "done"; marks: number; parts: Record<string, number> };

/** A lesson flown: its step, the time its condition has held, what its marks read; stepped by a sample a frame. */
export class LessonRun {
  step = 0;
  held = 0;
  t = 0;
  done = false;
  result: { marks: number; parts: Record<string, number> } | null = null;
  /** the hover held: its squared error summed and its time */
  private sq = 0;
  private sqT = 0;
  /** a flip: the roll turned in its step [°], when it began, the height then, the lowest since, when it ended, the time to level */
  rollTurn = 0;
  private flipAt: number | null = null;
  private flipH = 0;
  private flipLow = Infinity;
  flipS: number | null = null;
  flipLoss: number | null = null;
  recoverS: number | null = null;
  private flipEnd: number | null = null;
  touchSink: number | null = null;
  touchDrift: number | null = null;
  padDist: number | null = null;
  courseTime: number | null = null;
  missed = 0;
  hits = 0;

  constructor(
    readonly lesson: DroneLesson,
    /** the pad's place from the start [m east, north] */
    readonly padAt: [number, number] | null = null,
  ) {}

  get holdRms(): number {
    return this.sqT > 0 ? Math.sqrt(this.sq / this.sqT) : 99;
  }

  /** A frame: what happened (the next step said, the lesson done with its marks). */
  stepWith(s: LessonSample): LessonEvent[] {
    if (this.done || !(s.dt > 0)) return [];
    this.t += s.dt;
    this.missed = s.missed;
    this.hits = s.hits;
    if (s.courseTime !== null) this.courseTime = s.courseTime;
    const L = this.lesson;
    const S = L.steps[this.step]!;
    // (what the steps' marks read)
    if (L.id === "hover" && this.step === 2) {
      this.sq += (near(s) ** 2 + (s.agl - 2) ** 2) * s.dt;
      this.sqT += s.dt;
    }
    if (L.id === "flip" && this.step === 2) {
      this.rollTurn += s.rollRateDps * s.dt;
      if (this.flipAt === null && Math.abs(s.rollRateDps) > 200) {
        this.flipAt = this.t;
        this.flipH = s.agl;
      }
      if (this.flipAt !== null) this.flipLow = Math.min(this.flipLow, s.agl);
    }
    if (s.touchSink !== null && s.onGround && this.touchSink === null && this.step >= 1) {
      this.touchSink = s.touchSink;
      this.touchDrift = s.groundMs;
      if (this.padAt) this.padDist = Math.hypot(s.east - this.padAt[0], s.north - this.padAt[1]);
    }
    if (!S.until(s, this)) {
      this.held = 0;
      return [];
    }
    this.held += s.dt;
    if (this.held + 1e-9 < (S.holdS ?? 0)) return [];
    // (the step done)
    if (L.id === "flip" && this.step === 2) {
      this.flipS = this.flipAt === null ? null : this.t - this.flipAt;
      this.flipLoss = Math.max(0, this.flipH - this.flipLow);
      this.flipEnd = this.t;
    }
    if (L.id === "flip" && this.step === 3 && this.flipEnd !== null) this.recoverS = this.t - this.flipEnd - (S.holdS ?? 0);
    this.step++;
    this.held = 0;
    if (this.step >= L.steps.length) {
      this.done = true;
      this.result = L.marks(this);
      return [{ kind: "done", ...this.result }];
    }
    return [{ kind: "step", index: this.step, say: L.steps[this.step]!.say }];
  }
}

/** A lesson's gates on the Earth, round where it began (geodetic [°], heading [° true]): its course placed as a race's. */
export function lessonGates(l: DroneLesson, at: { lat: number; lon: number; hdg: number }): RaceGate[] {
  return placeCourse(at, at.hdg, l.course?.gates ?? [], { along: 0, across: 0 }).gates;
}
