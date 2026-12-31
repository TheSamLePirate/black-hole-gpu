// PLAN-REGLAGES-MACHINES RM11 (Sam's D17): the rail while a long wait lasts — src/load/wait-rail.ts. Each rule with its witnesses:
// a hitch moves nothing; a long wait turns the head gently (no jump, bounded, one there-and-back over the wait announced); the wait
// over, the view is eased back to where it was; the player's own look wins until the wait ends; the channel lost, nothing given back.
import { expect, test } from "bun:test";
import {
  ENTER_S,
  IDLE,
  PERIOD_MAX_S,
  PERIOD_MIN_S,
  PERIOD_UNKNOWN_S,
  PITCH_DEG,
  type RailInputs,
  type RailState,
  RETURN_MS,
  railOffset,
  SETTLE_MS,
  SETTLED_DEG,
  railPeriod,
  START_S,
  waitRailStep,
  YAW_DEG,
} from "../src/load/wait-rail";

/** frames at 60 Hz from `t0` to `t1` [ms]: the look each sets fed back as the next frame's look (the camera takes it) */
function run(
  s: RailState,
  look: [number, number],
  t0: number,
  t1: number,
  i: Omit<RailInputs, "now" | "look">,
  turn?: (now: number, look: [number, number]) => [number, number] | null,
) {
  const looks: [number, number][] = [];
  for (let now = t0; now <= t1; now += 1000 / 60) {
    const r = waitRailStep({ ...i, now, look }, s);
    s = r.state;
    if (r.setLook) look = r.setLook;
    const t = turn?.(now, look);
    if (t) look = t;
    looks.push(look);
  }
  return { s, look, looks };
}

const WAIT = { worldMissing: true, waitSince: 0, etaS: null, channel: "cockpit" as const, inputAt: null };

test("a hitch moves nothing; a long wait starts the rail at START_S, an announced one sooner", () => {
  // (negative: a wait shorter than START_S, none announced — the view untouched)
  const hitch = run(IDLE, [10, -5], 0, (START_S - 0.1) * 1000, WAIT);
  expect(hitch.s.phase).toBe("idle");
  expect(hitch.look).toEqual([10, -5]);
  // (positive: past START_S, rolling)
  expect(run(IDLE, [10, -5], 0, (START_S + 0.1) * 1000, WAIT).s.phase).toBe("rolling");
  // (announced long: rolling after the forced cockpit's ENTER_S)
  expect(run(IDLE, [0, 0], 0, (ENTER_S + 0.05) * 1000, { ...WAIT, etaS: 20 }).s.phase).toBe("rolling");
  // (nothing to turn, or the world shown: idle)
  expect(run(IDLE, [0, 0], 0, 5000, { ...WAIT, channel: "none" }).s.phase).toBe("idle");
  expect(run(IDLE, [0, 0], 0, 5000, { ...WAIT, worldMissing: false }).s.phase).toBe("idle");
});

test("rolling: bounded, without a jump, one there-and-back over the wait announced", () => {
  const r = run(IDLE, [30, 2], 0, 30_000, { ...WAIT, etaS: 20 });
  const ys = r.looks.map((l) => l[0] - 30);
  const ps = r.looks.map((l) => l[1] - 2);
  expect(Math.max(...ys.map(Math.abs))).toBeLessThanOrEqual(YAW_DEG + 1e-9);
  expect(Math.min(...ps)).toBeGreaterThanOrEqual(PITCH_DEG - 1e-9);
  expect(Math.max(...ps)).toBeLessThanOrEqual(1e-9);
  // (no jump: under 0.5° a frame at 60 Hz — the eased start included)
  const steps = r.looks.slice(1).map((l, k) => Math.hypot(l[0] - r.looks[k]![0], l[1] - r.looks[k]![1]));
  expect(Math.max(...steps)).toBeLessThan(0.5);
  // (it turns: past half the amplitude both ways)
  expect(Math.max(...ys)).toBeGreaterThan(YAW_DEG / 2);
  expect(Math.min(...ys)).toBeLessThan(-YAW_DEG / 2);
  // (one turn the wait announced long: back at the base at the period's end — its offset there nil)
  expect(railOffset(20, 20).map((x) => Math.abs(x) < 1e-9)).toEqual([true, true]);
  expect(railPeriod(20)).toBe(20);
  expect([railPeriod(2), railPeriod(400), railPeriod(null), railPeriod(-1)]).toEqual([
    PERIOD_MIN_S,
    PERIOD_MAX_S,
    PERIOD_UNKNOWN_S,
    PERIOD_UNKNOWN_S,
  ]);
});

test("the wait over: the view eased back to where it was, then idle", () => {
  const a = run(IDLE, [-40, 5], 0, 5_000, WAIT);
  expect(a.s.phase).toBe("rolling");
  expect(Math.abs(a.look[0] + 40)).toBeGreaterThan(1);
  const b = run(a.s, a.look, 5_000, 5_000 + RETURN_MS + 50, { ...WAIT, worldMissing: false, waitSince: null });
  expect(b.s.phase).toBe("idle");
  expect(b.look[0]).toBeCloseTo(-40, 6);
  expect(b.look[1]).toBeCloseTo(5, 6);
  // (eased: no step over 2° a frame on the way back)
  const steps = b.looks.slice(1).map((l, k) => Math.hypot(l[0] - b.looks[k]![0], l[1] - b.looks[k]![1]));
  expect(Math.max(...steps)).toBeLessThan(2);
});

test("back: the base held until a lagging camera is on it — not left short (the free camera's 0.67°, 16 Dec 2026)", () => {
  const a = run(IDLE, [0, 0], 0, 5_000, WAIT);
  // (a camera that takes only 40 % of each change asked: it lags behind what the rail sets)
  let cam: [number, number] = a.look;
  let s = a.s;
  for (let now = 5_000; now <= 5_000 + RETURN_MS + SETTLE_MS; now += 1000 / 60) {
    const r = waitRailStep({ ...WAIT, worldMissing: false, waitSince: null, now, look: cam }, s);
    s = r.state;
    if (r.setLook) cam = [cam[0] + 0.4 * (r.setLook[0] - cam[0]), cam[1] + 0.4 * (r.setLook[1] - cam[1])];
    if (s.phase === "idle") break;
  }
  expect(s.phase).toBe("idle");
  expect(Math.hypot(cam[0], cam[1])).toBeLessThan(SETTLED_DEG + 0.05);
  // (negative witness: the old end — idle once the eased time was up — left such a camera short)
  let cam2: [number, number] = a.look;
  for (let now = 5_000; now <= 5_000 + RETURN_MS; now += 1000 / 60) {
    const u = Math.min(1, (now - 5_000) / RETURN_MS);
    const e = u * u * (3 - 2 * u);
    const want: [number, number] = [a.look[0] * (1 - e), a.look[1] * (1 - e)];
    cam2 = [cam2[0] + 0.4 * (want[0] - cam2[0]), cam2[1] + 0.4 * (want[1] - cam2[1])];
  }
  expect(Math.hypot(cam2[0], cam2[1])).toBeGreaterThan(SETTLED_DEG);
});

test("the view's roll given back too, whatever the rig makes of it meanwhile — the Moon's horizon left 7° aslant, 31 Dec 2026", () => {
  const back = (keep: boolean) => {
    let s: RailState = IDLE;
    let look: [number, number] = [167.91, -79.84];
    let roll = 3.82;
    for (let now = 0; now <= 9_000; now += 1000 / 60) {
      const waiting = now < 7_000;
      const r = waitRailStep({ ...WAIT, channel: "free", worldMissing: waiting, waitSince: waiting ? 0 : null, now, look, roll }, s);
      s = r.state;
      if (r.setLook) look = r.setLook;
      if (keep && r.setLook) roll = r.setRoll!;
      // (the flight running again, the rig turns the view to what is set: its roll worked out on the way)
      if (!waiting && s.phase === "returning") roll -= 0.17;
    }
    expect(s.phase).toBe("idle");
    expect(look).toEqual([167.91, -79.84]);
    return roll;
  };
  expect(back(true)).toBeCloseTo(3.82, 6);
  // (the witness: the look alone given back, as before)
  expect(back(false)).toBeLessThan(-2);
});

test("a head has no roll: none set", () => {
  const r = waitRailStep({ ...WAIT, now: 5_000, look: [0, 0] }, IDLE);
  expect(r.setLook).toEqual([0, 0]);
  expect(r.setRoll).toBeUndefined();
});

test("the player's look wins until the wait ends; a look normalised past ±180° is not the player's", () => {
  // (positive: an input of the player's at 4 s — a slow drag of 0.3° — yielded, the rail sets nothing more, the view theirs)
  let s = run(IDLE, [0, 0], 0, 4_000, WAIT).s;
  expect(s.phase).toBe("rolling");
  const drag = waitRailStep({ ...WAIT, now: 4_020, look: [(s.last?.[0] ?? 0) + 0.3, s.last?.[1] ?? 0], inputAt: 4_010 }, s);
  expect(drag).toEqual({ state: { ...s, phase: "yielded" }, setLook: null });
  // (an input before the rail began — the forced cockpit's, the player's last before the wait — is not one)
  expect(waitRailStep({ ...WAIT, now: 4_020, look: s.last!, inputAt: 100 }, s).state.phase).toBe("rolling");
  // (positive: something else turned the view 10° — a program's aim —: yielded too)
  const r = run(IDLE, [0, 0], 0, 8_000, WAIT, (now, look) => (Math.abs(now - 4000) < 9 ? [look[0] + 10, look[1]] : null));
  expect(r.s.phase).toBe("yielded");
  s = r.s;
  const after = waitRailStep({ ...WAIT, now: 8_100, look: [77, 3] }, r.s);
  expect(after.setLook).toBeNull();
  // (the wait over: idle, nothing given back)
  const end = waitRailStep({ ...WAIT, worldMissing: false, waitSince: null, now: 9_000, look: [77, 3] }, r.s);
  expect(end).toEqual({ state: IDLE, setLook: null });
  // (negative: the camera normalising the rail's yaw past 180° — 170 + 20 read back as −170 — is not a player's turn)
  const wrap = run(IDLE, [170, 0], 0, 12_000, WAIT, (_now, look) => [((((look[0] + 180) % 360) + 360) % 360) - 180, look[1]]);
  expect(wrap.s.phase).toBe("rolling");
});

test("on the way back, a camera's own jump as the flight runs again is not the player's: the view still given back", () => {
  const a = run(IDLE, [-3, 9], 0, 6_000, WAIT);
  expect(a.s.phase).toBe("rolling");
  // (the wait over; on its first frame the camera writes its stale view — the base, 10° off the rail's last — then takes what is set)
  let s = a.s;
  let look: [number, number] = a.look;
  let first = true;
  for (let now = 6_000; now <= 6_000 + RETURN_MS + SETTLE_MS; now += 1000 / 60) {
    const r = waitRailStep({ ...WAIT, worldMissing: false, waitSince: null, now, look }, s);
    s = r.state;
    if (r.setLook) look = r.setLook;
    if (first && s.phase === "returning") {
      look = [-3, 9];
      first = false;
    }
    if (s.phase === "idle") break;
  }
  expect(s.phase).toBe("idle");
  expect(Math.hypot(look[0] + 3, look[1] - 9)).toBeLessThan(SETTLED_DEG + 1e-9);
  // (positive: an input of the player's on the way back still yields)
  const b = run(IDLE, [0, 0], 0, 6_000, WAIT);
  const r0 = waitRailStep({ ...WAIT, worldMissing: false, waitSince: null, now: 6_000, look: b.look }, b.s);
  expect(r0.state.phase).toBe("returning");
  expect(
    waitRailStep({ ...WAIT, worldMissing: false, waitSince: null, now: 6_050, look: b.look, inputAt: 6_040 }, r0.state).state.phase,
  ).toBe("yielded");
});

test("the channel changed under it (the craft left, the camera taken another way): idle, nothing given back", () => {
  const a = run(IDLE, [0, 0], 0, 5_000, WAIT);
  expect(a.s.phase).toBe("rolling");
  expect(waitRailStep({ ...WAIT, channel: "free", now: 5_020, look: a.look }, a.s)).toEqual({ state: IDLE, setLook: null });
});
