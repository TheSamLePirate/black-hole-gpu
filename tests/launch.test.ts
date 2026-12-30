import { describe, expect, test } from "bun:test";
import { gradedGrounds, PAD_GRADES, runwayGrade } from "../src/game/sites";
import { FRENCH } from "../src/i18n";
import { floodBox } from "../src/launch/flood-renderer";
import { ears, FSS, GOX, HOLES, MLP, moundTriangles, OAA, PLATEAU, POSTS, SKIRT, TRENCH, VEHICLE, VENT } from "../src/launch/layout";
import { PAD_CLEAR, PAD_CLOSED, padParts, STACK, VEHICLE_AXES } from "../src/launch/parts";
import {
  countClock,
  holdCount,
  movePad,
  PAD_TIMES,
  padStill,
  resumeCount,
  SHUTTLE_COUNT,
  startCount,
  stepCount,
} from "../src/launch/sequence";
import { dirToEarth, dirToPad, LAUNCH_SITES, padFrame, toEarth, toPad } from "../src/launch/sites";
import { padGround } from "../src/launch/surface";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { flatDir } from "./launch-help";

// The launch pads' plan, ground, parts and count (docs/PLAN-NAVETTE-HELICOPTERES.md N5 — src/launch).

const cross = (a: readonly number[], b: readonly number[]) => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];

describe("the land under the pad's lamps", () => {
  // (the box against the sphere itself: its points in the picture are in the box, and it is no wider than it must)
  test("the part of the image it may cover holds every point of it", () => {
    const R = 900,
      [tx, ty] = [0.9, 0.5];
    for (const at of [
      [0, 0, 3000],
      [1500, -200, 2500],
      [-2600, 900, 1200],
      [300, 40, -500],
      [0, -100, 1000],
      [5000, 0, 9000],
    ]) {
      const box = floodBox(at, R, tx, ty);
      const seen: [number, number][] = [];
      for (let i = 0; i < 4000; i++) {
        const z = 1 - (2 * i + 1) / 4000,
          a = i * 2.399963;
        const r = Math.sqrt(1 - z * z);
        const p = [at[0]! + R * r * Math.cos(a), at[1]! + R * r * Math.sin(a), at[2]! + R * z];
        if (p[2]! <= 1) continue;
        const [u, v] = [0.5 + (0.5 * p[0]!) / (p[2]! * tx), 0.5 - (0.5 * p[1]!) / (p[2]! * ty)];
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) seen.push([u, v]);
      }
      if (!box) {
        expect({ at, seen: seen.length }).toEqual({ at, seen: 0 });
        continue;
      }
      for (const [u, v] of seen) expect(u >= box[0] - 1e-9 && u <= box[2] + 1e-9 && v >= box[1] - 1e-9 && v <= box[3] + 1e-9).toBe(true);
    }
    const far = floodBox([0, 0, 9000], R, tx, ty)!;
    expect(far[2] - far[0]).toBeWithin(0.1, 0.13);
    expect(floodBox([0, 0, -2000], R, tx, ty)).toBeNull();
    expect(floodBox([9000, 0, 1000], R, tx, ty)).toBeNull();
    expect(floodBox([100, 0, 200], R, tx, ty)).toEqual([0, 0, 1, 1]);
  });
});

describe("the pad's plan", () => {
  test("an outline cut in ears covers it exactly once", () => {
    const area = (P: readonly (readonly [number, number])[]) =>
      P.reduce((s, p, i) => s + p[0] * P[(i + 1) % P.length]![1] - P[(i + 1) % P.length]![0] * p[1], 0) / 2;
    const T = ears(PLATEAU);
    expect(T.length).toBe(PLATEAU.length - 2);
    expect(T.reduce((s, t) => s + area(t.map((i) => PLATEAU[i]!)), 0)).toBeCloseTo(area(PLATEAU), 6);
    expect(() => ears([...PLATEAU].reverse())).toThrow();
  });
  test("the mound's faces all look up", () => {
    for (const { p } of moundTriangles()) {
      const n = cross(
        p[1].map((x, i) => x - p[0][i]!),
        p[2].map((x, i) => x - p[0][i]!),
      );
      expect(n[2]!).toBeGreaterThanOrEqual(-1e-9);
    }
  });
  test("the arms meet the vehicle: the crew's at the hatch, the hood on the tank's tip, the vent at the intertank", () => {
    // (the hatch: 32 m over the boosters' feet; the orbiter's flank 2.6 m out)
    expect(OAA.pivot[0] + OAA.length).toBeCloseTo(-2.65, 0);
    expect(Math.abs(OAA.pivot[2] - (VEHICLE[2] + 11.4))).toBeLessThan(0.7);
    expect(GOX.pivot[0] + GOX.length).toBeCloseTo(0, 6);
    expect(GOX.pivot[1]).toBeCloseTo(VEHICLE[1] + 5.28, 2);
    expect(VENT.pivot[0] + VENT.reach).toBeCloseTo(-4.35, 6);
    expect(FSS.floors.length).toBe(12);
  });
  test("the exhaust holes lie under the boosters' and the engines' nozzles", () => {
    const over = (e: number, n: number) => HOLES.some((h) => e > h[0] && e < h[1] && n > h[2] && n < h[3]);
    for (const e of [-6.35, 6.35]) expect(over(e, VEHICLE[1] + 5.3)).toBe(true);
    for (const [x, y] of [
      [0, 4.35],
      [1.5, 1.85],
      [-1.5, 1.85],
    ] as const)
      expect(over(-x, VEHICLE[1] - y)).toBe(true);
  });
});

describe("the ground of a pad", () => {
  test("the launcher's deck, the hardstand under it, the trench's hole, the flanks, nothing beyond", () => {
    expect(padGround(12, 20, 40)).toMatchObject({ u: MLP.top, on: "launcher" });
    expect(padGround(12, 20, 5)).toMatchObject({ u: 0, on: "mound" });
    expect(padGround(0, -5, 40)!.u).toBeCloseTo(TRENCH.floor, 6);
    expect(padGround(30, 0)!.u).toBe(0);
    const f = padGround(60, -80)!;
    expect(f.u).toBeLessThan(-3);
    expect(f.u).toBeGreaterThan(SKIRT);
    expect(f.n[0]).toBeGreaterThan(0.3);
    expect(padGround(300, 0)).toBeNull();
  });
  test("the crawlerway's ramp goes down at 5 %", () => {
    const [a, b] = [padGround(5, -200)!, padGround(5, -300)!];
    expect((a.u - b.u) / 100).toBeCloseTo(0.05, 2);
  });
});

describe("the pads on the Earth", () => {
  test("a pad's frame: there and back, its level over the sea", () => {
    for (const s of LAUNCH_SITES) {
      const F = padFrame(s, -29);
      const g = cartToGeodetic(WGS84_A, WGS84_F, F.o);
      expect((g.lat * 180) / Math.PI).toBeCloseTo(s.lat, 9);
      expect(g.h).toBeCloseTo(s.deck - 29, 6);
      const p = [12, -34, 56];
      toPad(F, toEarth(F, p)).forEach((x, i) => expect(x).toBeCloseTo(p[i]!, 6));
      dirToPad(F, dirToEarth(F, [0, 0, 1])).forEach((x, i) => expect(x).toBeCloseTo([0, 0, 1][i]!, 12));
    }
  });
  test("the two pads stand 2 657 m apart (NASA's figure)", () => {
    const [a, b] = LAUNCH_SITES.map((s) => padFrame(s, 0).o);
    expect(Math.abs(Math.hypot(a![0] - b![0], a![1] - b![1], a![2] - b![2]) - 2657)).toBeLessThan(15);
  });
  test("the relief is brought to the marsh's level under the whole mound, and left alone a kilometre off", () => {
    PAD_GRADES.forEach((r, i) => {
      const s = LAUNCH_SITES[i]!;
      for (const [e, n] of [
        [0, 0],
        [70, 60],
        [-90, -80],
        [0, -430],
        [-150, 150],
      ] as const) {
        const g = runwayGrade(flatDir(s.lat, s.lon, e, n));
        expect(g.level).toBeGreaterThan(0.99);
        expect(g.elev).toBe(s.ground);
      }
      expect(runwayGrade(flatDir(s.lat, s.lon, 900, 0)).level).toBe(0);
      expect(r.flags & 256).toBe(256);
      expect(gradedGrounds()).toContain(r);
    });
  });
});

describe("the parts", () => {
  test("every part's axes are right-handed and of unit length, whatever the state", () => {
    for (const pose of [PAD_CLEAR, PAD_CLOSED, { rss: 0.4, oaa: 0.3, hood: 0.7, gox: 0, vent: 0.5 }])
      for (const a of [...padParts(pose).map((p) => p.axes), ...STACK.map((p) => p.axes), VEHICLE_AXES]) {
        cross(a[0], a[1]).forEach((x, i) => expect(x).toBeCloseTo(a[2][i]!, 9));
        for (const v of a) expect(Math.hypot(...v)).toBeCloseTo(1, 9);
      }
  });
  test("clear, the arms' ends are well away from the vehicle", () => {
    const end = (id: string, L: number, pose = PAD_CLEAR) => {
      const p = padParts(pose).find((x) => x.id === id)!;
      return p.at.map((x, i) => x - p.axes[0][i]! * L);
    };
    expect(Math.hypot(...end("lc39-oaa", OAA.length, PAD_CLOSED).slice(0, 2))).toBeLessThan(6);
    expect(Math.hypot(...end("lc39-oaa", OAA.length).slice(0, 2))).toBeGreaterThan(20);
    expect(Math.hypot(...end("lc39-gox", GOX.length).slice(0, 2))).toBeGreaterThan(20);
  });
  test("the vehicle stands with its nose up, its fin south, its hatch west, its feet on the posts", () => {
    expect(VEHICLE_AXES[2]).toEqual([0, 0, 1]);
    expect(VEHICLE_AXES[1]).toEqual([0, -1, 0]);
    expect(VEHICLE[2] - 17.96).toBeCloseTo(MLP.top + POSTS, 6);
  });
});

describe("the moving parts and the count", () => {
  const run = (from: Parameters<typeof movePad>[0], goal: Parameters<typeof movePad>[1], s: number, each?: (p: typeof from) => void) => {
    let p = from;
    for (let i = 0; i < s * 10; i++) each?.((p = movePad(p, goal, 0.1)));
    return p;
  };
  test("each takes its time, and the vent's arm never moves under its hood", () => {
    const seen: number[] = [];
    const p = run(PAD_CLOSED, PAD_CLEAR, PAD_TIMES.rss + 1, (q) => {
      if (q.gox > 0) expect(q.hood).toBe(1);
      seen.push(q.oaa);
    });
    expect(padStill(p, PAD_CLEAR)).toBe(true);
    expect(seen.findIndex((x) => x >= 1) / 10).toBeCloseTo(PAD_TIMES.oaa, 0);
    run(PAD_CLEAR, PAD_CLOSED, 60, (q) => {
      if (q.hood < 1) expect(q.gox).toBe(0);
    });
    expect(movePad(PAD_CLEAR, PAD_CLEAR, 1)).toBe(PAD_CLEAR);
  });
  test("a count passes its events once each, in order, whatever the step", () => {
    for (const dt of [0.03, 1, 7, 90]) {
      let c = startCount(SHUTTLE_COUNT).count;
      const ids: string[] = [];
      while (c.t < 1) {
        const r = stepCount(c, dt);
        c = r.count;
        ids.push(...r.passed.map((e) => e.id));
      }
      expect(ids).toEqual(SHUTTLE_COUNT.map((e) => e.id));
      expect(c.cues.has("release")).toBe(true);
    }
  });
  test("it stops where a vehicle must, and does not go past; held, it does not move; resumed, it does", () => {
    let c = startCount(SHUTTLE_COUNT, -40).count;
    const r = stepCount(c, 30, -31);
    expect(r.count).toMatchObject({ t: -31, running: false, held: "stop" });
    expect(r.passed.map((e) => e.id)).toEqual(["handover"]);
    c = holdCount(c);
    expect(stepCount(c, 5).count.t).toBe(-40);
    expect(stepCount(resumeCount(c), 5).count.t).toBe(-35);
  });
  test("no time passed: the very same count, standing on its stop too", () => {
    const c = startCount(SHUTTLE_COUNT, -31).count;
    expect(stepCount(c, 0, -31)).toEqual({ count: c, passed: [] });
    expect(stepCount(c, 0, -31).count.running).toBe(true);
  });
  test("begun late, what was to be clear is clear and its cues are on", () => {
    const { count, goal } = startCount(SHUTTLE_COUNT, -12);
    expect(goal).toEqual({ oaa: 1, hood: 1, gox: 1 });
    expect([...count.cues]).toEqual(["deluge"]);
  });
  test("closed again, every part comes back against the vehicle; the vent's arm falls when sent", () => {
    let p = { ...PAD_CLEAR };
    for (let i = 0; i < 2000; i++) p = movePad(p, PAD_CLOSED, 1);
    expect(p).toEqual(PAD_CLOSED);
    for (let i = 0; i < 2000; i++) p = movePad(p, { ...PAD_CLOSED, vent: 1 }, 1);
    expect(p).toEqual({ ...PAD_CLOSED, vent: 1 });
  });
  test("on the second: an event due now is not past; the stop reached exactly, or stood on, holds", () => {
    expect([...startCount(SHUTTLE_COUNT, -16).count.cues]).toEqual([]);
    const c = startCount(SHUTTLE_COUNT, -41).count;
    expect(stepCount(c, 10, -31).count).toMatchObject({ t: -31, running: false, held: "stop" });
    expect(stepCount(startCount(SHUTTLE_COUNT, -31).count, 5, -31).count).toMatchObject({ t: -31, held: "stop" });
  });
  test("an event may hold the count itself: it stops just past it, the next ones not passed; resumed, it goes on", () => {
    const events = [
      { at: -20, id: "a" },
      { at: -10, id: "b", hold: true },
      { at: -5, id: "c" },
    ];
    const r = stepCount(startCount(events).count, 60);
    expect(r.passed.map((e) => e.id)).toEqual(["a", "b"]);
    expect(r.count).toMatchObject({ running: false, held: "b" });
    expect(r.count.t).toBeCloseTo(-10, 5);
    expect(stepCount(resumeCount(r.count), 60).passed.map((e) => e.id)).toEqual(["c"]);
  });
  test("the clock as launch control reads it", () => {
    expect(countClock(-540)).toBe("T−09:00");
    expect(countClock(-30.4)).toBe("T−00:31");
    expect(countClock(4.9)).toBe("T+00:04");
  });
  test("what is said has its French", () => {
    for (const e of SHUTTLE_COUNT) if (e.say) expect(FRENCH.get(e.say) ?? "").not.toBe("");
  });
});
