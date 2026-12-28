import { afterEach, describe, expect, test } from "bun:test";
import { alignItem, alignRelease, CATALOGUE, skyFor, starName } from "../src/controller/startrack";
import { captureCraft, checkCraft, restoreCraft } from "../src/controller/craftsave";
import { advanceFrameClock } from "../src/frameclock";
import { ourOrbitPose } from "../src/game/place";
import {
  ALIGN,
  type AlignIn,
  type AlignState,
  beginAlign,
  between,
  checkAlign,
  freshAlign,
  LOOKS,
  pairOf,
  setTracker,
  sizeOf,
  stepAlign,
  towardsStars,
  turnLeft,
  type V3,
  worstOf,
} from "../src/shuttle/alignment";
import { spin } from "../src/shuttle/arm";
import { flight, resetFlights } from "./helpers/flight";

// The Shuttle's inertial units and its star trackers (docs/PLAN-NAVETTE-HELICOPTERES.md, N34): the drift, what a tracker keeps and what stops it,
// the pair that serves, the platforms turned; then the whole of it in flight, by the flight engineer and by hand.

afterEach(resetFlights);

const AXES: V3[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const unit = (v: V3): V3 => v.map((x) => x / Math.hypot(...v)) as V3;
/** a star in each tracker's field, a third beside the first */
const STARS = [
  { id: 1, u: unit([...LOOKS[0]]) },
  { id: 2, u: unit([...LOOKS[1]]) },
  { id: 3, u: unit([LOOKS[0][0], 0.04, LOOKS[0][2]]) },
];
const sky = (over: Partial<AlignIn> = {}): AlignIn => ({
  ...{ dt: 1, axes: AXES, orbit: true, doors: [1, 1], power: true, imus: [true, true, true], stars: STARS, bright: [] },
  ...over,
});
const go = (A: AlignState, s: number, over: Partial<AlignIn> = {}) => {
  for (let k = 0; k < s; k++) stepAlign(A, sky(over));
};
const looking = () => {
  const A = freshAlign();
  setTracker(A, 0, "star");
  setTracker(A, 1, "star");
  return A;
};

describe("the platforms and the trackers", () => {
  test("a unit drifts a few tenths of a degree a day, one switched off does not; an hour in one step or in thousands, the same", () => {
    const A = freshAlign(),
      B = freshAlign();
    stepAlign(A, sky({ dt: 3600 }));
    for (let k = 0; k < 3600; k++) stepAlign(B, sky());
    A.off.forEach((o, u) => o.forEach((x, k) => expect(x).toBeCloseTo(B.off[u]![k]!, 9)));
    expect(worstOf(A, [true, true, true])).toBeWithin(0.008, 0.03);
    const C = freshAlign();
    stepAlign(C, sky({ dt: 3600, imus: [false, true, true] }));
    expect(sizeOf(C.off[0])).toBe(0);
    expect(worstOf(C, [true, false, false])).toBe(0);
  });

  test("a star kept once followed long enough; two at a right angle serve, two side by side do not", () => {
    const A = looking();
    go(A, ALIGN.keep - 2);
    expect([A.table.length, A.trackers[0].id, A.trackers[1].id]).toEqual([0, 1, 2]);
    go(A, 3);
    expect(A.table.map((s) => s.id).sort()).toEqual([1, 2]);
    expect(pairOf(A, STARS)!.angle).toBeWithin(80, 100);
    // (left for the next one: another in the field, not the one just followed)
    setTracker(A, 0, "break");
    go(A, 2);
    expect(A.trackers[0].id).toBe(3);
    go(A, ALIGN.keep);
    expect(A.table.map((s) => s.id).sort()).toEqual([1, 2, 3]);
    A.table = A.table.filter((s) => s.id !== 2);
    expect(pairOf(A, STARS)).toBeNull();
    expect(beginAlign(A, STARS)).toBe("pair");
    // (an hour old: gone)
    setTracker(A, 0, "idle");
    setTracker(A, 1, "idle");
    stepAlign(A, sky({ dt: ALIGN.old }));
    expect(A.table).toEqual([]);
  });

  test("what stops one: its door, the Sun, no power, the attitude lost; held open by the crew, the Sun does not", () => {
    const why = (over: Partial<AlignIn>, f?: (A: AlignState) => void) => {
      const A = looking();
      f?.(A);
      go(A, 2, over);
      return A.trackers[0].status;
    };
    const sun = [{ u: STARS[0]!.u, keep: 30 }];
    expect(why({})).toBe("");
    expect(why({ doors: [0.5, 1] })).toBe("DOOR");
    expect(why({ bright: sun })).toBe("BRITE");
    expect(why({ bright: sun }, (A) => void (A.trackers[0].open = true))).toBe("");
    expect(why({ power: false })).toBe("NO PWR");
    expect(why({ orbit: false })).toBe("NO PWR");
    expect(why({ stars: [] })).toBe("NO STAR");
    const far = (A: AlignState) => void (A.off = [2, 2, 2].map((x) => [x, 0, 0] as V3) as AlignState["off"]);
    expect(why({}, far)).toBe("NO STAR");
    // (a star asked by its number: that one, or none)
    expect(why({}, (A) => void (A.trackers[0].want = 2))).toBe("NO STAR");
    const T = freshAlign();
    setTracker(T, 0, "test");
    go(T, 2);
    expect(T.trackers[0].status).toBe("TEST");
    go(T, ALIGN.test);
    expect([T.trackers[0].status, T.trackers[0].mode]).toEqual(["", "idle"]);
  });

  test("the units chosen turned onto them in a minute, the others left; cut short by a dead bus, nothing is put right", () => {
    const A = looking();
    go(A, ALIGN.keep + 2);
    stepAlign(A, sky({ dt: 0.001 }));
    A.off = [1, 1, 1].map((x) => [x / 10, 0, 0] as V3) as AlignState["off"];
    A.units = [true, true, false];
    expect(beginAlign(A, STARS)).toBeNull();
    go(A, ALIGN.turn - 5);
    expect(sizeOf(A.off[0])).toBeGreaterThan(0.09);
    go(A, 6);
    expect(sizeOf(A.off[0])).toBeLessThan(0.01);
    expect(sizeOf(A.off[1])).toBeLessThan(0.01);
    expect(sizeOf(A.off[2])).toBeGreaterThan(0.09);
    expect(A.since).toBeLessThan(5);
    A.units = [false, false, false];
    expect(beginAlign(A, STARS)).toBe("units");
    A.units = [true, true, true];
    expect(beginAlign(A, STARS)).toBeNull();
    go(A, 5, { power: false });
    expect(A.turning).toBe(0);
    expect(sizeOf(A.off[2])).toBeGreaterThan(0.09);
  });

  test("a save's state read back; a broken one refused", () => {
    const A = looking();
    go(A, 20);
    expect(checkAlign(JSON.parse(JSON.stringify(A)))).toBe(true);
    for (const f of [
      (x: AlignState) => void (x.off[0][1] = Number.NaN),
      (x: AlignState) => void (x.trackers[0].mode = "no" as never),
      (x: AlignState) => void (x.table = [1, 2, 3, 4] as never),
      (x: AlignState) => void (x.units = [true] as never),
      (x: AlignState) => void (x.turning = "1" as never),
    ]) {
      const B = structuredClone(A);
      f(B);
      expect(checkAlign(B)).toBe(false);
    }
    expect(checkAlign(null)).toBe(false);
  });
});

test("the catalogue: a hundred bright stars, each its name, unit ways; Sirius the first", () => {
  expect(CATALOGUE.length).toBe(100);
  expect(starName(1)).toBe("Sirius");
  expect(starName(0)).toBe("");
  expect(CATALOGUE.every((s) => s.id > 0 && Math.abs(Math.hypot(...s.u) - 1) < 1e-12 && starName(s.id) !== "")).toBe(true);
});

test("an attitude with a star in each tracker, found from any other; what is left to turn is the turn", () => {
  const at = (axis: V3, deg: number) => AXES.map((v) => spin(v, unit(axis), (deg * Math.PI) / 180));
  for (const axes of [AXES, at([1, 2, 3], 130), at([0, 1, 0], 180), at([-3, 1, 0.2], 65)]) {
    const to = towardsStars(axes, CATALOGUE, [{ u: [0, 1, 0], keep: 83 }])!;
    LOOKS.forEach((l) => {
      const look = [0, 1, 2].map((k) => to[0]![k]! * l[0] + to[1]![k]! * l[1] + to[2]![k]! * l[2]) as V3;
      expect(Math.min(...CATALOGUE.map((s) => between(s.u, look)))).toBeLessThan(ALIGN.half / 2 + 0.1);
      expect(between(look, [0, 1, 0])).toBeGreaterThan(88);
    });
    // (turned by it, about the axes it is told on: there)
    const e = turnLeft(axes, to);
    const w = [0, 1, 2].map((k) => axes.reduce((s, a, i) => s + a[k]! * e[i]!, 0)) as V3;
    axes.map((a) => spin(a, unit(w), Math.hypot(...w))).forEach((a, k) => expect(between(a, to[k]!)).toBeLessThan(1e-3));
  }
  expect(Math.hypot(...turnLeft(AXES, AXES))).toBe(0);
  expect(towardsStars(AXES, CATALOGUE.slice(0, 1), [])).toBeNull();
});

function orbiting() {
  const P = ourOrbitPose({ body: "earth", altKm: 340, inc: 28 } as never, 0);
  const { c, msgs, s } = flight({ X: P.X, fwd: P.fwd, up: P.up, vel: P.vel } as never, false, "shuttle");
  const run = (seconds: number, until?: () => boolean, dt = 1 / 30) => {
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      if (until?.()) return i * dt;
      advanceFrameClock(1000 * dt);
      c.flyShip(dt, null as never);
      if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
    }
    return seconds;
  };
  run(0.1);
  return { c, s, msgs, run };
}

describe("in flight", () => {
  test("its sky: the axes square, the Earth's edge kept off", () => {
    const { c } = orbiting();
    const S = skyFor(c)!;
    expect(between(S.axes[0]!, S.axes[1]!)).toBeCloseTo(90, 4);
    // (340 km up, the Earth is 71.7° about its middle)
    expect(S.bright[2]!.keep).toBeWithin(78, 88);
  });

  test("« align » asked: the doors, two stars, the platforms turned, told by the stars' names; again while it turns, on the ground: said", () => {
    const { c, msgs, run } = orbiting();
    const X = c.orbiter.state;
    X.align = freshAlign();
    X.align.off = [0.3, 0.3, 0.3].map((x) => [x, 0, 0] as V3) as AlignState["off"];
    expect(c.orbiterAlign()).toMatch(/the ship turns to two stars/);
    const took = run(400, () => X.align!.turning > 0);
    expect(took).toBeLessThan(300);
    expect(c.orbiter.aligning).toBe(false);
    expect(c.orbiterAlign()).toMatch(/being set right/);
    expect(msgs.some((m) => /turned onto .+ and .+/.test(m))).toBe(true);
    run(ALIGN.turn + 2, undefined, 0.1);
    expect(c.orbiterInfo()!.alignment.misalignment).toBeLessThan(0.02);
    expect(c.orbiterInfo()!.alignment.table.length).toBeGreaterThanOrEqual(2);
  }, 60_000);

  test("a hand on the stick, Backspace, the order again: the ship is the crew's; held by something else, the stars as they pass", () => {
    const { c, msgs, run } = orbiting();
    c.orbiterAlign();
    run(5);
    expect(c.orbiter.toStars).not.toBeNull();
    const before = c.pilot.omega.map((x) => x);
    expect(Math.hypot(...before)).toBeGreaterThan(0.005);
    Object.assign(c, { touchInput: { pitch: 1, yaw: 0, roll: 0 } });
    run(0.2);
    Object.assign(c, { touchInput: { pitch: 0, yaw: 0, roll: 0 } });
    expect([c.orbiter.aligning, c.orbiter.toStars]).toEqual([false, null]);
    expect(msgs.at(-1)).toMatch(/yours again/);
    c.orbiterAlign();
    expect(c.releaseFlight().join()).toMatch(/star trackers/);
    expect([c.orbiter.aligning, c.orbiter.toStars]).toEqual([false, null]);
    c.orbiterAlign();
    expect(c.orbiterAlign()).toMatch(/let go/);
    c.pilot.setHold("prograde");
    expect(c.orbiterAlign()).toMatch(/as they pass/);
    expect(c.orbiter.toStars).toBeNull();
    // (degrees off: found by hand first)
    alignRelease(c);
    c.orbiter.state.align!.off = [5, 5, 5].map((x) => [x, 0, 0] as V3) as AlignState["off"];
    expect(c.orbiterAlign()).toMatch(/crew's sight/);
    expect(worstOf(c.orbiter.state.align!, [true, true, true])).toBeCloseTo(1, 6);
  });

  test("the pages' items: done, or refused as an illegal entry", () => {
    const { c } = orbiting();
    const S = c.orbiter.state;
    S.align = freshAlign();
    const A = () => S.align!;
    expect(alignItem(S, "imu", 11)).toBe(true);
    expect(A().units).toEqual([true, false, true]);
    expect([alignItem(S, "imu", 16), alignItem(S, "imu", 4), alignItem(S, "imu", 11, 2)]).toEqual([false, false, false]);
    expect(alignItem(S, "trk", 3)).toBe(true);
    expect(alignItem(S, "trk", 6)).toBe(true);
    expect(A().trackers.map((T) => T.mode)).toEqual(["star", "target"]);
    expect(alignItem(S, "trk", 12, 7)).toBe(true);
    expect(A().trackers[1].want).toBe(7);
    expect([alignItem(S, "trk", 12, 400), alignItem(S, "trk", 12), alignItem(S, "trk", 40)]).toEqual([false, false, false]);
    expect(alignItem(S, "trk", 15)).toBe(true);
    expect(A().trackers[0].open).toBe(true);
    A().table = [{ id: 1, age: 0, err: 0 }];
    expect(alignItem(S, "trk", 20)).toBe(true);
    expect(A().table).toEqual([]);
    expect(alignItem(S, "imu", 17)).toBe(true);
  });

  test("kept in a save; an older save, without it, still read", () => {
    const { c, run } = orbiting();
    run(1);
    c.orbiter.state.align!.off[0][0] = 0.125;
    const save = JSON.parse(JSON.stringify(captureCraft(c)));
    c.orbiter.state.align = freshAlign();
    restoreCraft(c, checkCraft(save)!);
    expect(c.orbiter.state.align!.off[0][0]).toBeCloseTo(0.125, 3);
    const old = JSON.parse(JSON.stringify(captureCraft(c)));
    const strip = (o: unknown): void => {
      if (!o || typeof o !== "object") return;
      delete (o as { align?: unknown }).align;
      Object.values(o).forEach(strip);
    };
    strip(old);
    expect(JSON.stringify(old)).not.toContain('"trackers"');
    restoreCraft(c, checkCraft(old)!);
    run(1);
    expect(c.orbiterInfo()!.alignment.trackers.length).toBe(2);
  });
});
