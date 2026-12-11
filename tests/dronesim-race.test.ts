// DS10 — the drone races' judge (drone/race.ts): the gates on the WGS84 Earth, crossed forwards inside their frame, in order; the
// clock to the hundredth whatever the frame rate; the laps; the ghost's tape; the local board.
import { describe, expect, test } from "bun:test";
import {
  axesOfQuat,
  BOARD_SIZE,
  boardEnter,
  crossGate,
  decodeTape,
  encodeTape,
  enuAt,
  GATE_REACH_M,
  gapSign,
  GHOST_DT,
  GhostRecorder,
  gateFrame,
  ghostAt,
  type Quat,
  quatOfAxes,
  type RaceEvent,
  type RaceGate,
  RaceJudge,
  type RaceRecord,
  raceTime,
  type V3,
} from "../src/drone/race";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

const D = Math.PI / 180;
const LAT = 48.8553,
  LON = 2.2988;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** a gate `east`, `north` metres from the course's place, its heading */
function gateAt(east: number, north: number, hdg: number, o: Partial<RaceGate> = {}): RaceGate {
  return {
    lat: LAT + north / 111_200,
    lon: LON + east / (111_320 * Math.cos(LAT * D)),
    agl: 2,
    hdg,
    w: 1.5,
    h: 1.5,
    ...o,
  };
}

describe("the gate's frame on the WGS84 Earth", () => {
  test("its centre at the ground's height plus its own, over the ellipsoid; its axes the ellipsoid's own", () => {
    const G = gateFrame(gateAt(0, 0, 30, { agl: 3 }), 52.4);
    const g = cartToGeodetic(WGS84_A, WGS84_F, G.c);
    expect(g.h).toBeCloseTo(55.4, 6);
    expect(g.lat / D).toBeCloseTo(LAT, 9);
    const { e, n, u } = enuAt(g.lat, g.lon);
    // (the way through: its heading's, level)
    expect(dot(G.n, e)).toBeCloseTo(Math.sin(30 * D), 9);
    expect(dot(G.n, n)).toBeCloseTo(Math.cos(30 * D), 9);
    expect(dot(G.n, u)).toBeCloseTo(0, 9);
    // (its right: the heading's right, level; its up the ellipsoid's normal — not the radius)
    expect(dot(G.r, e)).toBeCloseTo(Math.cos(30 * D), 9);
    expect(dot(G.r, n)).toBeCloseTo(-Math.sin(30 * D), 9);
    expect(dot(G.u, u)).toBeCloseTo(1, 12);
    const radial = Math.hypot(...G.c);
    expect(dot(G.u, G.c.map((x) => x / radial) as V3)).toBeLessThan(1 - 1e-6);
    for (const v of [G.n, G.r, G.u]) expect(Math.hypot(...v)).toBeCloseTo(1, 12);
  });
});

describe("a gate crossed", () => {
  const G = gateFrame(gateAt(0, 0, 90, { w: 2, h: 1.5 }), 40);
  // (a point `along` the way through, `right`, `up` from its centre)
  const at = (along: number, right = 0, up = 0) => add(add(add(G.c, G.n, along), G.r, right), G.u, up);

  test("forwards through its frame: passed, where along the segment, where in the frame", () => {
    const x = crossGate(G, at(-1, 0.4, -0.3), at(3, 0.4, -0.3))!;
    expect(x.inside).toBe(true);
    expect(x.k).toBeCloseTo(0.25, 9);
    expect(x.across).toBeCloseTo(0.4, 6);
    expect(x.up).toBeCloseTo(-0.3, 6);
  });

  test("backwards, or not reaching its plane: not crossed", () => {
    expect(crossGate(G, at(1), at(-1))).toBeNull();
    expect(crossGate(G, at(-2), at(-0.1))).toBeNull();
    expect(crossGate(G, at(0.1), at(2))).toBeNull();
  });

  test("on its plane at the end of a step: crossed (the next step does not count it twice)", () => {
    expect(crossGate(G, at(-1), at(0))?.inside).toBe(true);
    expect(crossGate(G, at(0), at(1))).toBeNull();
  });

  test("beside its frame: crossed, not passed — by how much; far off: another part of the plane, not this gate's", () => {
    const right = crossGate(G, at(-1, 1.05), at(1, 1.05))!;
    expect(right.inside).toBe(false);
    expect(right.across).toBeCloseTo(1.05, 6);
    const high = crossGate(G, at(-1, 0, 0.8), at(1, 0, 0.8))!;
    expect(high.inside).toBe(false);
    expect(crossGate(G, at(-1, 0.99, 0.74), at(1, 0.99, 0.74))!.inside).toBe(true);
    expect(crossGate(G, at(-1, 1 + GATE_REACH_M + 0.1), at(1, 1 + GATE_REACH_M + 0.1))).toBeNull();
    expect(crossGate(G, at(-1, 0, 0.75 + GATE_REACH_M + 0.1), at(1, 0, 0.75 + GATE_REACH_M + 0.1))).toBeNull();
    expect(crossGate(G, at(-1, 1 + GATE_REACH_M - 0.1), at(1, 1 + GATE_REACH_M - 0.1))).not.toBeNull();
  });
});

/** A course of three gates on a 40 m square's sides, flown anticlockwise from the start (south side, flown east). */
function square() {
  const gates = [gateAt(0, -20, 90), gateAt(20, 0, 0), gateAt(0, 20, 270)].map((g) => gateFrame(g, 35));
  return gates;
}

/** The drone flown round the square's circle (radius 20 m about its centre, 2 m over the ground) at `v` m/s, frames `dt` s. */
function flyCircle(J: RaceJudge, v: number, dt: number, until: number, o: { lift?: (t: number) => number } = {}) {
  const centre = gateFrame(gateAt(0, 0, 0), 35);
  const { e, n } = enuAt(LAT * D, LON * D);
  // (from the start's south point, a quarter before it: the start gate at a quarter-turn's time)
  const R = 20,
    w = v / R;
  const pos = (t: number): V3 => {
    const a = -Math.PI / 2 - Math.PI / 2 + w * t;
    return add(add(add(centre.c, e, R * Math.cos(a)), n, R * Math.sin(a)), centre.u, o.lift?.(t) ?? 0);
  };
  const ev: RaceEvent[] = [];
  let t = 0;
  let p = pos(0);
  while (t < until) {
    const t1 = t + dt;
    const q = pos(t1);
    ev.push(...J.step(t, p, t1, q));
    t = t1;
    p = q;
  }
  return { ev, quarter: Math.PI / 2 / w, lap: (2 * Math.PI) / w };
}

describe("the race's judge", () => {
  test("the start gate starts the clock, the gates in order, the lap at the line, the laps flown: done", () => {
    const J = new RaceJudge(square(), 2);
    const { ev, quarter, lap } = flyCircle(J, 10, 1 / 60, 40);
    expect(ev.map((e) => e.kind)).toEqual(["start", "gate", "gate", "lap", "gate", "gate", "lap", "finish"]);
    const start = ev[0]!;
    // (the start at the first quarter-turn; each lap a whole turn)
    expect(start.t).toBeCloseTo(quarter, 2);
    const laps = ev.filter((e) => e.kind === "lap") as Extract<RaceEvent, { kind: "lap" }>[];
    for (const l of laps) expect(l.time).toBeCloseTo(lap, 2);
    expect(laps.map((l) => l.lap)).toEqual([1, 2]);
    const fin = ev[ev.length - 1] as Extract<RaceEvent, { kind: "finish" }>;
    expect(fin.total).toBeCloseTo(2 * lap, 2);
    expect(J.status).toBe("done");
    // (done: nothing more)
    expect(flyCircle(J, 10, 1 / 60, 20).ev).toEqual([]);
  });

  test("the time to the hundredth whatever the frame rate: the crossing read between two frames", () => {
    const times = [1 / 240, 1 / 60, 1 / 25, 0.1].map((dt) => {
      const J = new RaceJudge(square(), 1);
      flyCircle(J, 12, dt, 20);
      return J.laps[0]!;
    });
    // (a circle cut by chords: the crossing's place on a chord is off the arc's by a hair, its time by far less than 5 ms)
    for (const x of times) expect(Math.abs(x - times[0]!)).toBeLessThan(0.005);
    expect(raceTime(times[0]!)).toBe(raceTime((2 * Math.PI * 20) / 12));
  });

  test("a gate missed is said, not passed: the drone must turn back for it — the lap does not count it", () => {
    const J = new RaceJudge(square(), 1);
    // (the second gate (east) flown over: 3 m up the frame at its quarter of the circle)
    const { ev } = flyCircle(J, 10, 1 / 60, 13, { lift: (t) => (t > 4 && t < 8 ? 3 : 0) });
    const kinds = ev.map((e) => e.kind);
    expect(kinds[0]).toBe("start");
    expect(kinds[1]).toBe("miss");
    const miss = ev[1] as Extract<RaceEvent, { kind: "miss" }>;
    expect(miss.gate).toBe(1);
    expect(miss.up).toBeCloseTo(3, 1);
    // (the rest of the circle: the third gate and the line crossed but not counted — the second still to pass)
    expect(kinds.filter((k) => k === "gate" || k === "lap")).toEqual([]);
    expect(J.next).toBe(1);
    expect(J.status).toBe("run");
  });

  test("before the start the clock reads 0; running, the lap's; done, the last lap's", () => {
    const J = new RaceJudge(square(), 1);
    expect(J.lapClock(5)).toBe(0);
    expect(J.bestLap()).toBeNull();
    const { quarter, lap } = flyCircle(J, 10, 1 / 60, 4);
    expect(J.status).toBe("run");
    expect(J.lapClock(quarter + 1)).toBeCloseTo(1, 2);
    const K = new RaceJudge(square(), 1);
    flyCircle(K, 10, 1 / 60, 20);
    expect(K.lapClock(999)).toBeCloseTo(lap, 2);
    expect(K.bestLap()).toBeCloseTo(lap, 2);
  });

  test("the best lap: the fastest flown so far", () => {
    const J = new RaceJudge(square(), 3);
    // (laps hand-made: each gate passed at t, 10 cm either side of its plane)
    const G = J.gates;
    const pass = (i: number, t: number) => J.step(t - 0.01, add(G[i]!.c, G[i]!.n, -0.1), t, add(G[i]!.c, G[i]!.n, 0.1));
    pass(0, 0);
    pass(1, 3);
    pass(2, 6);
    const l1 = pass(0, 10)[0] as Extract<RaceEvent, { kind: "lap" }>;
    pass(1, 13);
    pass(2, 16);
    const l2 = pass(0, 19)[0] as Extract<RaceEvent, { kind: "lap" }>;
    pass(1, 22);
    pass(2, 25);
    const l3 = pass(0, 30)[0] as Extract<RaceEvent, { kind: "lap" }>;
    expect([l1.best, l2.best, l3.best]).toEqual([true, true, false]);
    expect(l1.time).toBeCloseTo(10, 6);
    expect(l2.time).toBeCloseTo(9, 6);
    expect(J.bestLap()).toBeCloseTo(9, 6);
    // (done: the last lap's gates kept)
    expect(J.splits.map((s) => Math.round(s * 1e6) / 1e6)).toEqual([3, 6]);
  });

  test("a lap exactly as fast as the best: not a best (a tie does not take it)", () => {
    const J = new RaceJudge(square(), 3);
    const G = J.gates;
    // (each pass ending on the plane: its time the frame's own, exact)
    const pass = (i: number, t: number) => J.step(t - 0.25, add(G[i]!.c, G[i]!.n, -0.1), t, G[i]!.c);
    pass(0, 1);
    pass(1, 4);
    pass(2, 7);
    const l1 = pass(0, 11)[0] as Extract<RaceEvent, { kind: "lap" }>;
    pass(1, 14);
    pass(2, 17);
    const l2 = pass(0, 21)[0] as Extract<RaceEvent, { kind: "lap" }>;
    expect([l1.time, l2.time]).toEqual([10, 10]);
    expect([l1.best, l2.best]).toEqual([true, false]);
  });

  test("open (a lesson's slalom): its gates once, its last the line — one lap, done there", () => {
    const J = new RaceJudge(square(), 1, true);
    const G = J.gates;
    const pass = (i: number, t: number) => J.step(t - 0.25, add(G[i]!.c, G[i]!.n, -0.1), t, G[i]!.c);
    expect(pass(0, 1).map((e) => e.kind)).toEqual(["start"]);
    expect(pass(1, 4).map((e) => e.kind)).toEqual(["gate"]);
    expect(pass(2, 8).map((e) => e.kind)).toEqual(["lap", "finish"]);
    expect(J.laps).toEqual([7]);
    expect(J.status).toBe("done");
    // (closed, the same gates: the third a gate, the lap back through the first)
    const K = new RaceJudge(square(), 1);
    const p = (i: number, t: number) => K.step(t - 0.25, add(K.gates[i]!.c, K.gates[i]!.n, -0.1), t, K.gates[i]!.c);
    p(0, 1);
    p(1, 4);
    expect(p(2, 8).map((e) => e.kind)).toEqual(["gate"]);
    expect(p(0, 12).map((e) => e.kind)).toEqual(["lap", "finish"]);
  });

  test("one gate: each pass a lap", () => {
    const g = gateFrame(gateAt(0, 0, 90), 10);
    const J = new RaceJudge([g], 2);
    const p = (t: number) => J.step(t - 0.01, add(g.c, g.n, -0.1), t, add(g.c, g.n, 0.1));
    expect(p(1).map((e) => e.kind)).toEqual(["start"]);
    expect(p(6).map((e) => e.kind)).toEqual(["lap"]);
    expect(p(10).map((e) => e.kind)).toEqual(["lap", "finish"]);
  });
});

describe("the timing's figures", () => {
  test("to the hundredth; minutes past a minute", () => {
    expect(raceTime(12.344)).toBe("12.34");
    expect(raceTime(12.346)).toBe("12.35");
    expect(raceTime(9.5)).toBe("9.50");
    expect(raceTime(62.34)).toBe("1:02.34");
    expect(raceTime(59.999)).toBe("1:00.00");
    expect(raceTime(125.5)).toBe("2:05.50");
    expect(raceTime(-1)).toBe("0.00");
    expect(raceTime(Number.NaN)).toBe("--.--");
    // (a gap's sign as shown: one that rounds to 0.00 is level, +)
    expect([gapSign(0.3), gapSign(0), gapSign(-0.004), gapSign(-0.006), gapSign(-2)]).toEqual(["+", "+", "+", "−", "−"]);
  });
});

describe("the ghost", () => {
  const origin = gateFrame(gateAt(0, -20, 90), 35).c;
  const path = (t: number): V3 => [origin[0] + 10 * Math.cos(t), origin[1] + 10 * Math.sin(t), origin[2] + 0.5 * t];
  const turn = (t: number): Quat => [0, 0, Math.sin(t / 2), Math.cos(t / 2)];

  function record(until: number, dt = 1 / 120) {
    const R = new GhostRecorder("sq", origin);
    let t = 0;
    for (; t < until; t += dt) R.add(t, path(t), turn(t));
    return { R, tape: R.finish(1, until, path(until), turn(until)) };
  }

  test("sampled 30 a second at most, the line's crossing its last sample", () => {
    const { tape } = record(2);
    const n = tape.samples.length / 8;
    expect(n).toBeGreaterThanOrEqual(60);
    expect(n).toBeLessThanOrEqual(62);
    for (let i = 1; i < n - 1; i++) expect(tape.samples[i * 8]! - tape.samples[(i - 1) * 8]!).toBeGreaterThanOrEqual(GHOST_DT - 1e-4);
    expect(tape.samples[(n - 1) * 8]).toBeCloseTo(2, 5);
  });

  test("played back: where the drone was — to a centimetre between samples, its axes the drone's", () => {
    const { tape } = record(4);
    for (let t = 0; t <= 4; t += 0.0137) {
      const g = ghostAt(tape, t)!;
      const p = path(t);
      expect(Math.hypot(g.p[0] - p[0], g.p[1] - p[1], g.p[2] - p[2])).toBeLessThan(0.01);
      const q = turn(t);
      const d = Math.abs(g.q[0] * q[0] + g.q[1] * q[1] + g.q[2] * q[2] + g.q[3] * q[3]);
      expect(d).toBeGreaterThan(Math.cos(0.5 * D));
    }
    // (held at its ends)
    expect(ghostAt(tape, -3)!.p[2]).toBeCloseTo(path(0)[2], 3);
    expect(ghostAt(tape, 99)!.p[2]).toBeCloseTo(path(4)[2], 3);
    expect(ghostAt({ ...tape, samples: new Float32Array(0) }, 1)).toBeNull();
  });

  test("the line's crossing kept even a frame after the last sample", () => {
    const R = new GhostRecorder("sq", origin);
    R.add(0, path(0), turn(0));
    R.add(0.05, path(0.05), turn(0.05));
    // (within a sample's 1/30 s of the last one: the line's sample still taken)
    const tape = R.finish(1, 0.06, path(0.06), turn(0.06));
    expect(tape.samples.length / 8).toBe(3);
    expect(tape.samples[16]).toBeCloseTo(0.06, 6);
  });

  test("the short way about any axis: a blend near a half-turn not taken the long way round", () => {
    // (two turns about (x + y)/√2, of 2.9 and 3.3 rad, the second kept negated: half-way, 3.1 rad)
    const k = Math.SQRT1_2;
    const q = (a: number) => [k * Math.sin(a / 2), k * Math.sin(a / 2), 0, Math.cos(a / 2)];
    const qa = q(2.9),
      qb = q(3.3).map((x) => -x);
    const tape = { course: "x", lap: 1, origin: [0, 0, 0] as V3, samples: Float32Array.from([0, 0, 0, 0, ...qa, 1, 0, 0, 0, ...qb]) };
    const g = ghostAt(tape, 0.5)!;
    expect(Math.abs(g.q[3])).toBeCloseTo(Math.cos(1.55), 4);
    expect(Math.abs(g.q[0])).toBeCloseTo(k * Math.sin(1.55), 4);
  });

  test("the short way between two axes: a quaternion's sign flipped blends the same", () => {
    const tape = {
      course: "x",
      lap: 1,
      origin: [0, 0, 0] as V3,
      samples: Float32Array.from([0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, -Math.sin(0.1), -Math.cos(0.1)]),
    };
    const g = ghostAt(tape, 0.5)!;
    // (half-way: a turn of 0.1 rad about z, not the long way round)
    expect(Math.abs(g.q[3])).toBeCloseTo(Math.cos(0.05), 6);
    expect(g.p[0]).toBeCloseTo(0.5, 6);
  });

  test("kept as text and read back the same; anything else refused", () => {
    const { tape } = record(1.5);
    const back = decodeTape(encodeTape(tape))!;
    expect(back.course).toBe("sq");
    expect(back.lap).toBe(1);
    expect(back.origin).toEqual(tape.origin);
    expect(Array.from(back.samples)).toEqual(Array.from(tape.samples));
    expect(decodeTape("not json")).toBeNull();
    expect(decodeTape(JSON.stringify({ v: 2, course: "sq", lap: 1, origin: [0, 0, 0], s: "" }))).toBeNull();
    expect(decodeTape(JSON.stringify({ v: 1, course: "sq", lap: 0, origin: [0, 0, 0], s: "" }))).toBeNull();
    expect(decodeTape(JSON.stringify({ v: 1, course: "sq", lap: 1, origin: [0, 0], s: "" }))).toBeNull();
    expect(decodeTape(JSON.stringify({ v: 1, course: "sq", lap: 1, origin: [0, 0, 0], s: btoa("abc") }))).toBeNull();
    // (whole samples only: 4 bytes are not one)
    expect(decodeTape(JSON.stringify({ v: 1, course: "sq", lap: 1, origin: [0, 0, 0], s: btoa("abcd") }))).toBeNull();
  });
});

describe("the axes as a quaternion", () => {
  test("any rotation's axes back from its quaternion", () => {
    for (const [ax, an] of [
      [[0, 0, 1], 0],
      [[0, 0, 1], 0.3],
      [[0.8, 0.36, 0.48], 3.1],
      [[0.36, 0.8, -0.48], -3.0],
      [[0.48, -0.36, 0.8], 3.0],
      [[1, 0, 0], 2.9],
      [[0, 1, 0], -3.1],
      [[0.6, -0.48, 0.64], 3.13],
      [[0.36, 0.48, -0.8], 1.7],
    ] as [V3, number][]) {
      const s = Math.sin(an / 2);
      const q: Quat = [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(an / 2)];
      const [f, l, u] = axesOfQuat(q);
      const q2 = quatOfAxes(f, l, u);
      const d = Math.abs(q[0] * q2[0] + q[1] * q2[1] + q[2] * q2[2] + q[3] * q2[3]);
      expect(d).toBeCloseTo(1, 9);
    }
  });
});

describe("the local board", () => {
  const rec = (lap: number): RaceRecord => ({ lap, at: "2026-12-11T00:00:00Z", craft: "fpv5-freestyle" });
  test("the fastest first, its size bounded, the rank said; off the board: 0", () => {
    let board: RaceRecord[] = [];
    for (const l of [20, 18, 25, 19]) board = boardEnter(board, rec(l)).board;
    expect(board.map((r) => r.lap)).toEqual([18, 19, 20, 25]);
    expect(boardEnter(board, rec(18.5)).rank).toBe(2);
    for (let i = 0; i < 20; i++) board = boardEnter(board, rec(30 + i)).board;
    expect(board.length).toBe(BOARD_SIZE);
    expect(boardEnter(board, rec(99)).rank).toBe(0);
    expect(boardEnter(board, rec(1)).rank).toBe(1);
  });
});
