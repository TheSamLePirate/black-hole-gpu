import { expect, test } from "bun:test";
import {
  ARM,
  add,
  armPose,
  armReach,
  dot,
  endAt,
  inLimits,
  type Joints,
  jointsRead,
  len,
  PLACES,
  porAngles,
  porOf,
  shoulderAt,
  spin,
  type V3,
} from "../src/shuttle/arm";
import {
  type ArmEvent,
  type ArmHand,
  type ArmState,
  armStep,
  type ArmTask,
  type ArmWorld,
  bayFree,
  beginTask,
  checkEnd,
  endHolding,
  endOf,
  IDLE,
  loadPlace,
  newArm,
  PACE,
  readyArm,
  stowed,
  taskRefused,
  typeEnd,
} from "../src/shuttle/armdrive";
import { ALOFT, BERTHED, clearance, gripOf, heldBy, nearCradle, onPin, pinOff, type Placed } from "../src/shuttle/payload";

// The Shuttle's arm (docs/PLAN-NAVETTE-HELICOPTERES.md, N11): its joints and what they reach, its locks, its hand, its sequences — Hubble taken
// from its berth, let go over the bay, taken again, laid back —, never through anything.

const world = (over: Partial<ArmWorld> = {}): ArmWorld => ({ bus: true, bay: 1, free: null, ...over });
/** A sequence run to its end: its events, its time, the least room it left. */
function run(A: ArmState, id: ArmTask, w: ArmWorld, most = 1500) {
  expect([id, beginTask(A, id, w)]).toEqual([id, null]);
  const seen: ArmEvent[] = [];
  let t = 0,
    gap = Infinity,
    what = "",
    was = A.load,
    step = 0;
  for (; t < most && A.task; t += 0.1) {
    const q = [...A.q];
    seen.push(...armStep(A, IDLE, w, 0.1));
    const share = A.load === "arm" && was === "arm" ? PACE.loaded : 1;
    was = A.load;
    step = Math.max(step, ...A.q.map((x, i) => Math.abs(x - q[i]!) / (ARM.rate[i]! * share * 0.1)));
    if (A.load === "free" && !w.free) w.free = ghost(A);
    const held = A.load === "arm" ? loadPlace(A) : null;
    const c = nearCradle(A.q) && !held ? { gap: 9, what: "" } : clearance(A.q, held, held ? null : loadPlace(A, w.free));
    const byBerth = !!held && c.what === "berth";
    if (!byBerth && c.gap < gap) (gap = c.gap), (what = c.what);
  }
  if (process.env.TRACE) console.log(id, { t, gap, what, step, stop: A.stop }, seen.join(" "), A.q.map((x) => x.toFixed(1)).join(" "));
  // (no joint faster than it turns, a third of it with Hubble)
  expect([id, step <= 1.001]).toEqual([id, true]);
  return { seen, t, gap, what, step };
}
/** where Hubble was when the snare opened: it stays there */
let last: Placed | null = null;
const ghost = (_A: ArmState) => last;

test("the model's arm: straight in its cradles, rolled out over the sill", () => {
  const P = armPose(PLACES.cradle, 0);
  expect(P.shoulder.map((x) => +x.toFixed(4))).toEqual([2.0877, 4.2072, 8.5865]);
  expect(P.wrist[2]).toBeCloseTo(-3.8983, 3);
  // (the hand's end in the model: 6.62 m aft of its origin)
  expect(P.at[2]).toBeCloseTo(-6.62, 2);
  expect(shoulderAt(0).lean).toBeCloseTo((ARM.roll * Math.PI) / 180, 9);
  expect(shoulderAt(1)).toEqual({ at: [expect.closeTo(ARM.out[0], 6), expect.closeTo(ARM.out[1], 6), ARM.out[2]], lean: 0 });
  // (a pitch raises what is beyond it, a yaw turns it to the right — x is the left)
  expect(armPose([0, 30, 0, 0, 0, 0]).at[1]).toBeGreaterThan(8);
  expect(armPose([30, 0, 0, 0, 0, 0]).at[0]).toBeLessThan(0);
});

test("its joints from its end: exact, wherever it reaches", () => {
  let r = 12345,
    n = 0;
  const R = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 3000; k++) {
    const q = ARM.lo.map((l, i) => l + (ARM.hi[i]! - l) * R()) as Joints;
    if (q[2] > -3) continue;
    n++;
    const P = armPose(q);
    const b = armReach(P, q)!;
    expect(b).not.toBeNull();
    expect(inLimits(b)).toBe(true);
    const B = armPose(b);
    expect(len(add(B.at, P.at, -1))).toBeLessThan(1e-6);
    expect(Math.min(dot(B.dir, P.dir), dot(B.up, P.up))).toBeGreaterThan(1 - 1e-9);
  }
  expect(n).toBeGreaterThan(2500);
  // (out of reach: said)
  expect(armReach({ at: [2.7, 25, 8], dir: [0, 1, 0], up: [0, 0, 1] }, PLACES.above)).toBeNull();
});

test("its end as the crew reads it: NASA's own angles from NASA's own joints; the six figures there and back", () => {
  // (the PDRS Operations Checklist: shoulder yaw, pitch, elbow, wrist pitch, yaw, roll → pitch, yaw, roll. The real shoulder leans 19.5° out
  //  on its pedestal, the model's stands upright: leant here as the real one, its roll counted from there)
  const LEAN = 19.5;
  for (const [joints, read] of [
    [
      [0, 25, -25, 5, 0, 0],
      [5, 2, 0],
    ],
    [
      [-13, 42, -23, -20, 4, 0],
      [2, 351, 0],
    ],
    [
      [29.2, 27.6, -35.5, -39.9, -4.7, 37.2],
      [309, 0, 52],
    ],
    [
      [39, 6.1, -36.6, -47.6, -114, 13.5],
      [51, 324, 121],
    ],
  ] as const) {
    const P = armPose(jointsRead([...joints]));
    const out = (v: V3) => spin(v, [0, 0, 1], (-LEAN * Math.PI) / 180);
    const [p, y, r] = porAngles({ dir: out(P.dir), up: out(P.up) });
    const off = [p - read[0], y - read[1], r - LEAN - read[2]].map((x) => Math.abs(x - 360 * Math.round(x / 360)));
    expect([joints, Math.max(...off) < 1.6]).toEqual([joints, true]);
  }
  expect(porOf(armPose([0, 0, 0, 0, 0, 0])).map((x) => Math.round(x))).toEqual([-1282, -108, -445, 0, 0, 0]);
  for (const q of [PLACES.above, [20, 80, -60, -20, 10, 30], [-70, 40, -90, 30, -50, -120]] as Joints[]) {
    const P = armPose(q);
    const B = endAt(porOf(P));
    expect(len(add(B.at, P.at, -1))).toBeLessThan(1e-9);
    expect(Math.min(dot(B.dir, P.dir), dot(B.up, P.up))).toBeGreaterThan(1 - 1e-9);
  }
});

test("the crew's own end point: typed figure by figure, checked, flown to; refused with none, out of reach, in the cabin", () => {
  const A = readyArm("none");
  A.q = [...PLACES.above];
  const w = world();
  expect(taskRefused(A, "opr", w)).toBe("noend");
  // (one figure typed: the others are where the arm is; its check asked again after each)
  const at = porOf(endOf(A));
  typeEnd(A, 0, Math.round(at[0] + 60));
  typeEnd(A, 2, Math.round(at[2] - 60));
  expect(A.opr!.end.map((x, k) => (k === 2 || k === 0 ? 0 : Math.abs(x - at[k]!) < 0.06))).toEqual([0, true, 0, true, true, true]);
  expect(A.opr!.check).toBe("");
  expect(checkEnd(A, w)).toBe(true);
  expect(A.opr!.check).toBe("GOOD");
  const R = run(A, "opr", w);
  expect(R.seen).toEqual(["done"]);
  porOf(endOf(A)).forEach((x, k) => expect(Math.abs(x - A.opr!.end[k]!)).toBeLessThan(0.5));
  expect(R.t).toBeLessThan(120);
  // (farther than it is long; through the cabin)
  typeEnd(A, 2, -2000);
  expect([checkEnd(A, w), A.opr!.check, taskRefused(A, "opr", w)]).toEqual([false, "FAIL", "reach"]);
  // (off its cradles only)
  const B = newArm("none");
  typeEnd(B, 0, -1200);
  expect(taskRefused(B, "opr", w)).not.toBeNull();
});

test("held as it was taken: the grip there and back", () => {
  const e = armPose([20, 80, -60, -20, 10, 30]);
  const g = gripOf(e, ALOFT);
  const p = heldBy(e, g);
  expect(len(add(p.at, ALOFT.at, -1))).toBeLessThan(1e-9);
  const back = endHolding(ALOFT, g);
  expect(len(add(back.at, e.at, -1))).toBeLessThan(1e-9);
  expect(dot(back.dir, e.dir)).toBeCloseTo(1, 9);
  expect(pinOff(onPin(BERTHED), BERTHED)).toEqual({
    across: expect.closeTo(0, 6),
    along: expect.closeTo(0, 6),
    askew: expect.closeTo(0, 4),
  });
});

test("the whole day: rolled out, Hubble off its berth, let go, taken again, laid back, the arm home", () => {
  const A = newArm("berth");
  const w = world();
  expect(bayFree(A)).toBe(false);
  let R = run(A, "deploy", w);
  expect(R.seen).toEqual(["out", "unlatched", "done"]);
  expect(R.t).toBeGreaterThan(PACE.out + PACE.cradle);
  R = run(A, "grapple", w);
  expect(R.seen).toContain("grappled");
  expect(R.gap).toBeGreaterThan(0.12);
  // (still on its berth's latches: it does not move)
  expect(len(add(loadPlace(A)!.at, BERTHED.at, -1))).toBeLessThan(1e-6);
  R = run(A, "raise", w);
  expect(R.seen).toEqual(["unberthed", "done"]);
  expect(R.gap).toBeGreaterThan(0.12);
  expect(len(add(loadPlace(A)!.at, ALOFT.at, -1))).toBeLessThan(0.02);
  last = loadPlace(A);
  R = run(A, "release", w);
  expect(R.seen).toEqual(["released", "done"]);
  expect(A.load).toBe("free");
  R = run(A, "grapple", w);
  expect(R.seen).toContain("grappled");
  R = run(A, "berth", w);
  expect(R.seen).toEqual(["berthed", "done"]);
  R = run(A, "release", w);
  expect(A.load).toBe("berth");
  R = run(A, "stow", w);
  expect(R.seen).toEqual(["latched", "in", "done"]);
  expect(stowed(A)).toBe(true);
}, 60_000);

const push = (over: Partial<ArmHand>): ArmHand => ({ ...IDLE, ...over });
const drive = (A: ArmState, hand: ArmHand, w: ArmWorld, s: number) => {
  const ev: ArmEvent[] = [];
  for (let t = 0; t < s; t += 0.05) ev.push(...armStep(A, hand, w, 0.05));
  return ev;
};

test("by hand: its end along the ship's axes, along its own, about them; eased; one joint alone", () => {
  const w = world();
  const A = readyArm("none");
  A.brakes = false;
  A.q = [10, 80, -80, 0, 0, 0];
  const e0 = endOf(A);
  drive(A, push({ move: [0, 1, 0] }), w, 5);
  const e1 = endOf(A);
  // (up at most 0.3 m/s, from a stop: no other way, no turn)
  const d = add(e1.at, e0.at, -1);
  expect(d[1]).toBeWithin(1.1, 1.5);
  expect(Math.hypot(d[0], d[2])).toBeLessThan(1e-3);
  expect(dot(e1.dir, e0.dir)).toBeGreaterThan(1 - 1e-9);
  // (let go: it stops within a second)
  drive(A, IDLE, w, 1.5);
  const rest = endOf(A).at;
  drive(A, IDLE, w, 1);
  expect(len(add(endOf(A).at, rest, -1))).toBeLessThan(0.002);
  // (to the right is −x; ahead the nose's way; about its end's axes: ahead is the way it points)
  drive(A, push({ move: [1, 0, 0] }), w, 2);
  expect(endOf(A).at[0]).toBeLessThan(rest[0] - 0.2);
  A.mode = "end";
  const p0 = endOf(A);
  drive(A, push({ move: [0, 0, 1] }), w, 2);
  expect(dot(add(endOf(A).at, p0.at, -1), p0.dir)).toBeGreaterThan(0.2);
  // (turned about its right: the way it points rises towards its top, its place kept)
  drive(A, IDLE, w, 2);
  const q0 = endOf(A);
  drive(A, push({ turn: [1, 0, 0] }), w, 3);
  const q1 = endOf(A);
  expect(dot(q1.dir, q0.up)).toBeGreaterThan(0.08);
  expect(len(add(q1.at, q0.at, -1))).toBeLessThan(1e-3);
  // (one joint, at its own rate: the others still)
  drive(A, IDLE, w, 2);
  A.mode = "joint";
  A.joint = 5;
  const j0 = [...A.q];
  drive(A, push({ joint: 1 }), w, 2);
  expect(A.q[5]! - j0[5]!).toBeCloseTo(2 * ARM.rate[5]!, 0);
  expect(A.q.slice(0, 5)).toEqual(j0.slice(0, 5) as number[]);
  // (its brakes on, no power, the doors not open: nothing moves)
  for (const stop of [() => (A.brakes = true), () => ((A.brakes = false), (A.power = false))]) {
    stop();
    const s = [...A.q];
    drive(A, push({ joint: 1 }), w, 1);
    expect(A.q).toEqual(s as Joints);
  }
  A.power = true;
  const s = [...A.q];
  drive(A, push({ joint: 1 }), world({ bay: 0.9 }), 1);
  drive(A, push({ joint: 1 }), world({ bus: false }), 1);
  expect(A.q).toEqual(s as Joints);
});

test("the systems' computer lost: a sequence stops and none begins, its end stays; a joint still turns", () => {
  const w = world();
  const lost = world({ gpc: false });
  const A = readyArm("none");
  A.brakes = false;
  A.q = [...PLACES.up];
  expect(taskRefused(A, "stow", lost)).toBe("gpc");
  expect(beginTask(A, "stow", w)).toBeNull();
  drive(A, IDLE, w, 3);
  expect(A.task).not.toBeNull();
  drive(A, IDLE, lost, 0.2);
  expect(A.task).toBeNull();
  A.brakes = false;
  A.mode = "ship";
  const s = [...A.q];
  drive(A, push({ move: [0, 1, 0] }), lost, 2);
  expect(A.q).toEqual(s as Joints);
  A.mode = "joint";
  A.joint = 5;
  drive(A, push({ joint: 1 }), lost, 1);
  expect(A.q[5]!).toBeGreaterThan(s[5]!);
});

test("what stops it: the cabin, its reach, a joint's end — said once, and it may come back", () => {
  const w = world();
  const A = readyArm("none");
  A.brakes = false;
  A.q = [...PLACES.up];
  const e = drive(A, push({ move: [0, -1, 0] }), w, 60);
  expect(e.filter((x) => x === "stopped")).toHaveLength(1);
  expect(A.stop).toBe("doors");
  expect(clearance(A.q, null, null).gap).toBeGreaterThan(0.1);
  const y = endOf(A).at[1];
  drive(A, push({ move: [0, 1, 0] }), w, 3);
  expect(endOf(A).at[1]).toBeGreaterThan(y + 0.3);
  expect(A.stop).toBeNull();
  // (as far as it goes)
  drive(A, push({ move: [0, 1, 0] }), w, 120);
  expect(A.stop).toBe("reach");
  A.mode = "joint";
  A.joint = 4;
  drive(A, push({ joint: 1 }), w, 60);
  expect(A.stop).toBe("limit");
  expect(A.q[4]).toBeLessThanOrEqual(ARM.hi[4]);
});

test("its locks: what each order waits for", () => {
  const A = newArm("berth");
  expect(taskRefused(A, "deploy", world({ bay: 0.5 }))).toBe("bay");
  expect(taskRefused(A, "deploy", world({ bus: false }))).toBe("bus");
  for (const o of ["grapple", "stow", "raise", "berth", "release"] as const) expect([o, taskRefused(A, o, world())]).toEqual([o, "in"]);
  const B = readyArm("none");
  expect(["deploy", "grapple", "raise", "release"].map((o) => taskRefused(B, o as ArmTask, world()))).toEqual([
    "out",
    "nothing",
    "empty",
    "empty",
  ]);
  const C = readyArm("free");
  // (sixty metres over the bay: too far; nothing seen: too far too)
  expect(taskRefused(C, "grapple", world({ free: { ...ALOFT, at: add(ALOFT.at, [0, 60, 0]) } }))).toBe("far");
  expect(taskRefused(C, "grapple", world())).toBe("far");
  expect(taskRefused(C, "grapple", world({ free: ALOFT }))).toBeNull();
  // (the pedestals do not roll with the brace on, nor in with the arm out; the cradles do not shut on nothing)
  const D = newArm("none");
  Object.assign(D, { power: true, outWant: 1 });
  drive(D, IDLE, world(), 5);
  expect(D.out).toBe(0);
  const E = readyArm("none");
  Object.assign(E, { outWant: 0, cradleWant: 0 });
  drive(E, IDLE, world(), 50);
  expect([E.out, E.cradle]).toEqual([1, 1]);
  // (the berth's latches open only on what the arm holds)
  const F = readyArm("berth");
  F.latchWant = 0;
  drive(F, IDLE, world(), 30);
  expect(F.latch).toBe(1);
  // (a sequence with the doors closing on it: stopped)
  const G = newArm("berth");
  beginTask(G, "deploy", world());
  armStep(G, IDLE, world({ bay: 0.9 }), 0.1);
  expect(G.task).toBeNull();
});

test("a sequence asked at the wrong time, cut short, met half way: what it does", () => {
  const w = world({ free: ALOFT });
  const held = () => {
    const A = readyArm("free");
    Object.assign(A, { q: armReach(onPin(ALOFT), A.q)!, load: "arm", snare: 1, snareWant: 1, brakes: false });
    A.grip = gripOf(endOf(A), ALOFT);
    return A;
  };
  for (const o of ["grapple", "stow"] as const) expect([o, taskRefused(held(), o, w)]).toEqual([o, "holding"]);
  expect(taskRefused(newArm("none"), "stow", w)).toBe("in");
  // (let go while the berth's latches close: not before they are shut)
  const A = held();
  Object.assign(A, { latch: 0.4, latchWant: 1 });
  expect(beginTask(A, "release", w)).toBe("latching");
  expect(A.task).toBeNull();
  // (what stopped it forgotten as another begins; its brakes let go, its power on)
  const B = held();
  Object.assign(B, { stop: "cabin", brakes: true, power: false, latch: 0, latchWant: 0 });
  expect(beginTask(B, "berth", w)).toBeNull();
  expect([B.stop, B.brakes, B.power]).toEqual([null, false, true]);
  // (the brakes thrown on its way: it stands, the sequence over)
  armStep(B, IDLE, w, 0.1);
  expect(B.task).not.toBeNull();
  B.brakes = true;
  const q = [...B.q];
  armStep(B, IDLE, w, 0.1);
  expect([B.task, B.q]).toEqual([null, q as Joints]);
  // (its berth's latches closing on it by hand: berthing, it only waits for them; raised, it stops)
  for (const [id, leg, after] of [
    ["berth", 2, { id: "berth", leg: 3 }],
    ["raise", 2, null],
  ] as const) {
    const C = held();
    Object.assign(C, { latch: 0.5, latchWant: 1, task: { id, leg } });
    const c = [...C.q];
    armStep(C, IDLE, w, 0.1);
    expect([id, C.task, C.q]).toEqual([id, after, c as Joints]);
  }
  // (the snare shut on nothing in a sequence: over, not tried for ever)
  const D = readyArm("free");
  Object.assign(D, { brakes: false, task: { id: "grapple", leg: 3 } });
  const ev = drive(D, IDLE, w, 40);
  expect(ev.filter((x) => x === "missed")).toHaveLength(1);
  expect([D.task, D.snare]).toEqual([null, 0]);
  // (Hubble gone out of its reach on the way, round it or straight onto it: it stops, and says so)
  for (const leg of [1, 2]) {
    const H = readyArm("free");
    Object.assign(H, { brakes: false, task: { id: "grapple", leg } });
    const far = armStep(H, IDLE, world({ free: { ...ALOFT, at: add(ALOFT.at, [0, 40, 0]) } }), 40);
    expect([leg, far, H.stop, H.task]).toEqual([leg, ["stopped"], "reach", null]);
  }
  // (stowed: its brakes on)
  const E = readyArm("none");
  run(E, "stow", world());
  expect([E.brakes, stowed(E), taskRefused(E, "stow", world())]).toEqual([true, true, "in"]);
  // (the time held, or turned back: nothing)
  const F = newArm("none");
  Object.assign(F, { power: true, brace: true, outWant: 1, out: 0.5 });
  for (const dt of [0, -1]) expect([armStep(F, IDLE, world(), dt), F.out]).toEqual([[], 0.5]);
  // (its way by hand cut by the brakes: taken up again from a stop)
  const G = readyArm("none");
  G.brakes = false;
  G.q = [10, 80, -80, 0, 0, 0];
  drive(G, push({ move: [0, 1, 0], turn: [0, 0, 1] }), world(), 2);
  expect(Math.min(len(G.v), len(G.w))).toBeGreaterThan(0.1);
  G.brakes = true;
  drive(G, push({ move: [0, 1, 0] }), world(), 0.05);
  expect([G.v, G.w]).toEqual([
    [0, 0, 0],
    [0, 0, 0],
  ]);
});

test("the snare: shut on nothing it opens again; within ten centimetres and fifteen degrees it takes", () => {
  const near = (dx: number, askew: number) => {
    const A = readyArm("free");
    A.brakes = false;
    A.q = armReach(onPin(ALOFT), PLACES.up)!;
    const r = (askew * Math.PI) / 180;
    const [X, Y, Z] = ALOFT.axes;
    // (Hubble a little aside, turned about its own axis)
    const axes = [
      add([X[0] * Math.cos(r), X[1] * Math.cos(r), X[2] * Math.cos(r)], Z, -Math.sin(r)),
      Y,
      add([Z[0] * Math.cos(r), Z[1] * Math.cos(r), Z[2] * Math.cos(r)], X, Math.sin(r)),
    ] as Placed["axes"];
    const w = world({ free: { at: add(ALOFT.at, Y, dx), axes } });
    A.snareWant = 1;
    return { A, ev: drive(A, IDLE, w, 20) };
  };
  expect(near(0.05, 5).ev).toEqual(["grappled"]);
  expect(near(0.05, 5).A.load).toBe("arm");
  for (const [dx, a] of [
    [0.15, 0],
    [0, 20],
  ] as const) {
    const { A, ev } = near(dx, a);
    expect(ev).toEqual(["missed"]);
    expect([A.load, A.snare, A.snareWant]).toEqual(["free", 0, 0]);
  }
});
