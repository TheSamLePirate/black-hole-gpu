// DS10 — the drone's lessons and graded challenges (drone/lessons.ts): each step said and judged on the live samples, held as long
// as it asks, the next said at once; the marks at the end from what the steps read (the place held, the touch, the course's time and
// its misses, the flip's speed, height and recovery, the pad's distance); the gates set out round where the lesson began.
import { describe, expect, test } from "bun:test";
import { DRONE_LESSONS, lerpMark, lessonById, lessonGates, type LessonEvent, LessonRun, type LessonSample } from "../src/drone/lessons";

const base = (o: Partial<LessonSample> = {}): LessonSample => ({
  dt: 1 / 30,
  armed: false,
  onGround: true,
  agl: 0.02,
  east: 0,
  north: 0,
  groundMs: 0,
  climbMs: 0,
  rollDeg: 0,
  pitchDeg: 0,
  rollRateDps: 0,
  mode: "angle",
  gates: 0,
  courseDone: false,
  courseTime: null,
  missed: 0,
  hits: 0,
  touchSink: null,
  ...o,
});

/** `seconds` of frames of a sample */
function fly(r: LessonRun, seconds: number, s: Partial<LessonSample>): LessonEvent[] {
  const out: LessonEvent[] = [];
  for (let t = 0; t < seconds - 1e-9; t += 1 / 30) out.push(...r.stepWith(base(s)));
  return out;
}

describe("the lessons", () => {
  test("five, each with its steps, its mode and its brief; found by id", () => {
    expect(DRONE_LESSONS.map((l) => l.id)).toEqual(["hover", "square", "slalom", "flip", "land"]);
    for (const l of DRONE_LESSONS) {
      expect(l.steps.length).toBeGreaterThanOrEqual(2);
      expect(lessonById(l.id)).toBe(l);
    }
    expect(lessonById("nope")).toBeNull();
    expect(lerpMark(0.3, 0.3, 1.5)).toBe(1);
    expect(lerpMark(1.5, 0.3, 1.5)).toBe(0);
    expect(lerpMark(0.9, 0.3, 1.5)).toBeCloseTo(0.5, 9);
  });

  test("take off and hold: each step said in turn, held as long as it asks; the marks from the place held and the touch", () => {
    const r = new LessonRun(lessonById("hover")!);
    // (not armed, or armed in Acro: still the first step)
    expect(fly(r, 1, { armed: false })).toEqual([]);
    expect(fly(r, 1, { armed: true, mode: "acro" })).toEqual([]);
    const e1 = fly(r, 1 / 30, { armed: true });
    expect(e1.map((e) => e.kind)).toEqual(["step"]);
    expect(r.step).toBe(1);
    // (2 m held 2 s — 1.9 s not enough)
    expect(fly(r, 1.9, { armed: true, onGround: false, agl: 2.1 })).toEqual([]);
    fly(r, 0.2, { armed: true, onGround: false, agl: 1 });
    expect(r.step).toBe(1);
    // (the dip restarted the hold: 0.5 s more is not 2 s)
    fly(r, 0.5, { armed: true, onGround: false, agl: 2.1 });
    expect(r.step).toBe(1);
    fly(r, 1.6, { armed: true, onGround: false, agl: 2.1 });
    expect(r.step).toBe(2);
    // (the place held 8 s, 0.5 m off: its error measured — its hold its own, not the last step's carried on —; a drift out
    // restarts it)
    fly(r, 6.5, { armed: true, onGround: false, agl: 2, east: 0.5 });
    expect(r.step).toBe(2);
    fly(r, 0.5, { armed: true, onGround: false, agl: 2, east: 2 });
    expect(r.step).toBe(2);
    fly(r, 8.1, { armed: true, onGround: false, agl: 2, east: 0.5 });
    expect(r.step).toBe(3);
    // (landed at 0.6 m/s, then disarmed: done, marked)
    fly(r, 0.1, { armed: true, onGround: true, agl: 0.02, touchSink: 0.6 });
    expect(r.step).toBe(4);
    const end = fly(r, 1 / 30, { armed: false, onGround: true, touchSink: 0.6 });
    const done = end.find((e) => e.kind === "done") as Extract<LessonEvent, { kind: "done" }>;
    expect(done).toBeDefined();
    expect(r.done).toBe(true);
    // (the place: its RMS over the hold — 0.5 m mostly, 2 m for half a second — marked of 60; the touch of 40)
    expect(r.holdRms).toBeGreaterThan(0.5);
    expect(r.holdRms).toBeLessThan(0.75);
    expect(done.parts.touch).toBe(Math.round(40 * lerpMark(0.6, 0.5, 2)));
    expect(done.marks).toBe(done.parts.place! + done.parts.touch!);
    expect(done.marks).toBeGreaterThan(50);
    expect(fly(r, 1, { armed: true })).toEqual([]);
  });

  test("the square and the slalom: done when their course is; marked by its time and its misses", () => {
    for (const [id, mode, good] of [
      ["square", "angle", 14],
      ["slalom", "horizon", 9],
    ] as const) {
      const r = new LessonRun(lessonById(id)!);
      fly(r, 0.1, { armed: true, mode, onGround: false, agl: 1 });
      expect(r.step).toBe(1);
      const e = fly(r, 0.1, { armed: true, mode, onGround: false, agl: 1.5, courseDone: true, courseTime: good, missed: 0 });
      const d = e.find((x) => x.kind === "done") as Extract<LessonEvent, { kind: "done" }>;
      expect(d.marks).toBe(100);
      const r2 = new LessonRun(lessonById(id)!);
      fly(r2, 0.1, { armed: true, mode, onGround: false, agl: 1 });
      const e2 = fly(r2, 0.1, { armed: true, mode, onGround: false, agl: 1.5, courseDone: true, courseTime: good * 2, missed: 1, hits: 1 });
      const d2 = e2.find((x) => x.kind === "done") as Extract<LessonEvent, { kind: "done" }>;
      expect(d2.marks).toBeLessThan(60);
      expect(d2.parts.clean).toBe(0);
    }
    // (the slalom asks Horizon: in Angle, it waits)
    const r = new LessonRun(lessonById("slalom")!);
    fly(r, 1, { armed: true, mode: "angle", onGround: false, agl: 2 });
    expect(r.step).toBe(0);
  });

  test("the flip: a whole turn counted from the roll rate, its time, the height it lost, the time to level again", () => {
    const r = new LessonRun(lessonById("flip")!);
    fly(r, 1.1, { armed: true, onGround: false, agl: 10 });
    expect(r.step).toBe(1);
    fly(r, 0.1, { armed: true, onGround: false, agl: 10, mode: "acro" });
    expect(r.step).toBe(2);
    // (half a turn: not yet)
    fly(r, 0.3, { armed: true, onGround: false, agl: 9.5, mode: "acro", rollRateDps: 600 });
    expect(r.step).toBe(2);
    expect(r.rollTurn).toBeCloseTo(180, 0);
    fly(r, 0.3, { armed: true, onGround: false, agl: 8.5, mode: "acro", rollRateDps: 600 });
    expect(r.step).toBe(3);
    expect(r.flipS!).toBeGreaterThan(0.5);
    expect(r.flipS!).toBeLessThan(0.65);
    // (from 9.5 m when the roll began to 8.5 m)
    expect(r.flipLoss).toBeCloseTo(1, 6);
    // (level within a second and a half, held 1 s)
    fly(r, 0.5, { armed: true, onGround: false, agl: 8.5, mode: "acro", rollDeg: 30 });
    const e = fly(r, 1.1, { armed: true, onGround: false, agl: 8.5, mode: "acro" });
    const d = e.find((x) => x.kind === "done") as Extract<LessonEvent, { kind: "done" }>;
    expect(r.recoverS!).toBeCloseTo(0.5, 1);
    expect(d.parts.height).toBe(40);
    expect(d.marks).toBeGreaterThan(70);
  });

  test("the pad: the distance from its centre at the touch, the sink, the drift", () => {
    const r = new LessonRun(lessonById("land")!, [0, 12]);
    fly(r, 0.1, { armed: true, onGround: false, agl: 1.5 });
    expect(r.step).toBe(1);
    const e = fly(r, 0.1, { armed: true, onGround: true, agl: 0.02, north: 12.2, touchSink: 0.4, groundMs: 0.2 });
    const d = e.find((x) => x.kind === "done") as Extract<LessonEvent, { kind: "done" }>;
    expect(r.padDist).toBeCloseTo(0.2, 6);
    expect(d.marks).toBe(100);
    const r2 = new LessonRun(lessonById("land")!, [0, 12]);
    fly(r2, 0.1, { armed: true, onGround: false, agl: 1.5 });
    const e2 = fly(r2, 0.1, { armed: true, onGround: true, north: 8, touchSink: 1.5, groundMs: 1 });
    expect((e2.find((x) => x.kind === "done") as Extract<LessonEvent, { kind: "done" }>).marks).toBeLessThan(30);
  });

  test("the gates set out round where it began, along its heading and across to its right", () => {
    const G = lessonGates(lessonById("square")!, { lat: 45, lon: 6, hdg: 90 });
    expect(G.length).toBe(4);
    const R = 6_371_008.8;
    const D = Math.PI / 180;
    // (heading east: the first gate 6 m east, flown east; the second 12 m east and 6 m south, flown south)
    expect((G[0]!.lon - 6) * D * R * Math.cos(45 * D)).toBeCloseTo(6, 6);
    expect(G[0]!.hdg).toBe(90);
    expect((G[1]!.lat - 45) * D * R).toBeCloseTo(-6, 6);
    expect(G[1]!.hdg).toBe(180);
    expect(lessonGates(lessonById("hover")!, { lat: 45, lon: 6, hdg: 0 })).toEqual([]);
  });
});
