// PLAN-DRONE-SIM-AAA DS11: the drone in the room — its kind on the wire (a page that does not know it refuses it), its block in the
// surfaces' bytes (its airframe, its rotors over their hover, its props, its wash), armed; what the game sends of a flown drone (its
// place the drone's, not the jet's it was taken from; its sticks as a craft's commands); another's drone read between its samples, its
// model its airframe's, its rotors heard as the flown drone's are (DSIM-7).
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { droneVoice } from "../src/audio/drone-voice";
import { hoverOmegaOf } from "../src/controller/droneflight";
import { droneAirframeOf, droneMeshKey, kindIndex, kindOf, otherDroneVoice } from "../src/controller/netcraft";
import { droneApi } from "../src/drone/api";
import { AIRFRAME_PRESETS, FPV5_FREESTYLE, WHOOP_65 } from "../src/drone/presets";
import { ourGroundPose } from "../src/game/place";
import { type CraftSample, DRONE, decodeCraft, type DroneVisual, emptyVisual, encodeCraft, F_ARMED, KINDS } from "../src/net/proto";
import { RemoteTrack } from "../src/net/remote";
import { setGroundRelief } from "../src/system/our-surface";
import { courseById } from "../src/drone/courses";
import {
  challengeOf,
  confirmDroneResult,
  DEFAULT_RULES,
  droneCourseOf,
  droneLane,
  type Match,
  ScoreSheet,
  scenarioOf,
  spawnOf,
} from "../src/game/match";
import { DNF_S, rankingLine } from "../src/ui/netmatch-pure";
import { flight, resetFlights } from "./helpers/flight";

const mem = new Map<string, string>();
const realLs = (globalThis as { localStorage?: unknown }).localStorage;
beforeAll(() => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
});
afterEach(() => {
  resetFlights();
  mem.clear();
});
afterAll(() => {
  setGroundRelief("earth", null);
  (globalThis as { localStorage?: unknown }).localStorage = realLs;
});

const block = (o: Partial<DroneVisual> = {}): DroneVisual => ({
  preset: 1,
  rotors: [1.0213, 0.9876, 2.5, 0],
  health: [1, 0.6, 0, 1],
  wash: 0.42,
  ...o,
});

const sample = (o: Partial<CraftSample> = {}): CraftSample => ({
  slot: 3,
  seq: 7,
  t: 1000,
  frame: 0,
  body: 0,
  kind: DRONE,
  flags: 1 | F_ARMED,
  p: [4_201_000.25, 168_000.5, 4_780_000.75],
  v: [3, -1, 0.5],
  q: [0, 0, 0, 1],
  w: [0, 0, 0],
  a: [0, 0, 0],
  vis: { ...emptyVisual(), throttle: 0.55, pitch: -0.25, roll: 0.5, yaw: -0.75, drone: block() },
  ...o,
});

/** the 5″ taken from the F-35's seat at Edwards (a flat ground: 702 m), its boot grace waited out */
function taken() {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  d.fly();
  run.fly(5.5);
  return { run, d };
}

describe("the drone in the room (DS11)", () => {
  test("its kind: the drone's own — not the Ranger's index 0 it fell to —, read back as the drone", () => {
    expect(KINDS[DRONE]).toBe("drone");
    expect(kindIndex("drone")).toBe(DRONE);
    expect(kindIndex("drone")).not.toBe(kindIndex("ranger"));
    expect(kindOf(DRONE)).toBe("drone");
    // (the others kept: the walker no craft, a kind past the list none)
    expect(kindOf(kindIndex("f35"))).toBe("f35");
    expect(kindOf(4)).toBeNull();
    expect(kindOf(KINDS.length)).toBeNull();
  });

  test("its sample: 104 bytes, its block within its steps, armed, its sticks; its surfaces 0 — an aeroplane's sample unchanged", () => {
    const s = sample();
    const b = encodeCraft(s);
    expect(b.byteLength).toBe(104);
    const r = decodeCraft(b)!;
    expect(r.kind).toBe(DRONE);
    expect(r.flags & F_ARMED).toBe(F_ARMED);
    expect(r.p).toEqual(s.p);
    const D = r.vis.drone!;
    expect(D.preset).toBe(1);
    D.rotors.forEach((x, i) => expect(Math.abs(x - s.vis.drone!.rotors[i]!)).toBeLessThanOrEqual(0.5e-4));
    D.health.forEach((x, i) => expect(Math.abs(x - s.vis.drone!.health[i]!)).toBeLessThanOrEqual(1 / 30));
    expect(D.health[2]).toBe(0);
    expect(D.health[0]).toBe(1);
    expect(Math.abs(D.wash - 0.42)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(r.vis.throttle - 0.55)).toBeLessThan(0.005);
    expect(Math.abs(r.vis.pitch + 0.25)).toBeLessThan(0.01);
    expect(Math.abs(r.vis.roll - 0.5)).toBeLessThan(0.01);
    expect(Math.abs(r.vis.yaw + 0.75)).toBeLessThan(0.01);
    for (const k of ["gear", "flaps", "brake", "stovl", "fan", "nozzle", "alpha", "cl", "mach", "steer", "comp", "boost"] as const)
      expect(r.vis[k]).toBe(0);
    // (its bounds: a rotor past 6.55 its hover kept at it, a health past 1 at 1, a wash past 5.1 at it, a preset past 255 at it)
    const big = decodeCraft(
      encodeCraft(
        sample({ vis: { ...emptyVisual(), drone: block({ rotors: [9, -1, 1, 1], health: [2, -1, 1, 1], wash: 9, preset: 999 }) } }),
      ),
    )!;
    expect(big.vis.drone!.rotors[0]).toBe(6.5535);
    expect(big.vis.drone!.rotors[1]).toBe(0);
    expect(big.vis.drone!.health[0]).toBe(1);
    expect(big.vis.drone!.health[1]).toBe(0);
    expect(big.vis.drone!.wash).toBe(5.1);
    expect(big.vis.drone!.preset).toBe(255);
    // (no block given: its bytes 0 — not an aeroplane's surfaces read as rotors)
    const none = decodeCraft(encodeCraft(sample({ vis: { ...emptyVisual(), gear: 1, flaps: 1, alpha: 12 } })))!;
    expect(none.vis.drone).toEqual({ preset: 0, rotors: [0, 0, 0, 0], health: [0, 0, 0, 0], wash: 0 });
    expect(none.vis.gear).toBe(0);
    // (an F-35's: its surfaces, no block)
    const jet = decodeCraft(encodeCraft(sample({ kind: 3, vis: { ...emptyVisual(), gear: 1, flaps: 0.5, alpha: 12.5, drone: block() } })))!;
    expect(jet.vis.drone).toBeUndefined();
    expect(jet.vis.gear).toBe(1);
    expect(jet.vis.alpha).toBe(12.5);
    // (a page that knows six kinds refuses the drone's: its kind past them — as this one does a kind past its seven)
    const later = new Uint8Array(encodeCraft(sample()));
    later[14] = KINDS.length;
    expect(decodeCraft(later)).toBeNull();
  });

  test("read between its samples: its rotors and props eased, its airframe the latest's", () => {
    const tr = new RemoteTrack(3);
    tr.push(sample({ t: 0, vis: { ...emptyVisual(), drone: block({ rotors: [1, 1, 1, 1], health: [1, 1, 1, 1], wash: 0, preset: 0 }) } }));
    tr.push(
      sample({ t: 0.1, vis: { ...emptyVisual(), drone: block({ rotors: [2, 2, 2, 2], health: [0, 0, 0, 0], wash: 1, preset: 1 }) } }),
    );
    const mid = tr.at(0.05)!.vis.drone!;
    mid.rotors.forEach((x) => expect(Math.abs(x - 1.5)).toBeLessThan(1e-9));
    mid.health.forEach((x) => expect(Math.abs(x - 0.5)).toBeLessThan(1e-9));
    expect(Math.abs(mid.wash - 0.5)).toBeLessThan(1e-9);
    expect(mid.preset).toBe(1);
    // (a block only in the later sample: its; a drone just taken from a jet: the jet till the drone's own sample, no mix of the two; an
    // aeroplane's: its surfaces eased, no block)
    const late = new RemoteTrack(4);
    late.push(sample({ t: 0, vis: { ...emptyVisual(), throttle: 0.2 } }));
    late.push(sample({ t: 0.1, vis: { ...emptyVisual(), throttle: 0.6, drone: block({ preset: 2 }) } }));
    expect(late.at(0.05)!.vis.drone).toEqual(block({ preset: 2 }));
    const taken = new RemoteTrack(6);
    taken.push(sample({ t: 0, kind: 3, vis: { ...emptyVisual(), throttle: 0.2 } }));
    const drone = sample({ t: 0.1, vis: { ...emptyVisual(), throttle: 0.6, drone: block({ preset: 2 }) } });
    taken.push(drone);
    expect([taken.at(0.05)!.kind, taken.at(0.05)!.vis.drone]).toEqual([3, undefined]);
    expect([taken.at(0.1)!.kind, taken.at(0.1)!.vis.drone]).toEqual([drone.kind, block({ preset: 2 })]);
    const jet = new RemoteTrack(5);
    jet.push(sample({ t: 0, kind: 3, vis: { ...emptyVisual(), throttle: 0.2, gear: 1 } }));
    jet.push(sample({ t: 0.1, kind: 3, vis: { ...emptyVisual(), throttle: 0.6, gear: 0 } }));
    const j = jet.at(0.05)!.vis;
    expect(j.drone).toBeUndefined();
    expect("drone" in j).toBe(false);
    expect(Math.abs(j.throttle - 0.4)).toBeLessThan(1e-9);
    expect(Math.abs(j.gear - 0.5)).toBeLessThan(1e-9);
  });

  test("its model its airframe's; an index this page does not know: the 5″'s; its rotors heard as the flown drone's", () => {
    expect(droneAirframeOf(block({ preset: 1 }))).toBe(AIRFRAME_PRESETS[1]!);
    expect(droneAirframeOf(block({ preset: 1 })).id).toBe(WHOOP_65.id);
    expect(droneAirframeOf(block({ preset: 200 }))).toBe(FPV5_FREESTYLE);
    expect(droneAirframeOf(undefined)).toBe(FPV5_FREESTYLE);
    expect(droneMeshKey(WHOOP_65)).toBe(`drone:${WHOOP_65.id}` as never);
    expect(droneMeshKey(WHOOP_65)).not.toBe(droneMeshKey(FPV5_FREESTYLE));
    const D = block({ preset: 1, rotors: [1, 1.2, 0.8, 0], health: [1, 0.6, 1, 0], wash: 0.3 });
    const h = hoverOmegaOf(WHOOP_65);
    const want = droneVoice({
      omega: D.rotors.map((r) => r * h),
      health: D.health,
      wash: [0.3, 0.3, 0.3, 0.3],
      id: WHOOP_65.id,
      diameter: WHOOP_65.prop.diameter,
      hoverOmega: h,
    });
    expect(otherDroneVoice(D)).toEqual(want);
    // (the whoop's, not the 5″'s: its blades pass faster at its hover)
    expect(otherDroneVoice(D)[0]!.bpfHz).toBeGreaterThan(otherDroneVoice({ ...D, preset: 0 })[0]!.bpfHz * 1.5);
  });

  test("DSIM-7: the flown drone as the room sees it — its place the drone's, not the jet's; armed, its rotors, its sticks", () => {
    const { run } = taken();
    const c = run.c;
    const R = c.droneRun!;
    // (on the ground, disarmed: still rotors, its airframe the 5″'s — index 0 —, whole props)
    let N = c.droneNet()!;
    expect(N.armed).toBe(false);
    expect(N.drone.preset).toBe(AIRFRAME_PRESETS.indexOf(FPV5_FREESTYLE));
    expect(N.drone.rotors).toEqual([0, 0, 0, 0]);
    expect(N.drone.health).toEqual([1, 1, 1, 1]);
    // (its place: the sample's — within centimetres of the drone, metres from the jet's seat it was taken from)
    const own = c.netOwnState()!;
    expect(own.frame).toBe(0);
    expect(own.body).toBe(0);
    const p = R.flight.position();
    expect(Math.hypot(own.p[0] - p[0], own.p[1] - p[1], own.p[2] - p[2])).toBeLessThan(0.05);
    // (armed, lifted: its rotors about their hover; its sticks the radio's, the pitch turned to a craft's nose up +)
    c.droneArm(true);
    run.fly(0.3);
    c.pilot.throttle = 0.55;
    run.fly(1.2);
    N = c.droneNet()!;
    expect(N.armed).toBe(true);
    for (const r of N.drone.rotors) {
      expect(r).toBeGreaterThan(0.6);
      // (climbing at 55 % throttle: about twice its hover — well within the wire's 6.55)
      expect(r).toBeLessThan(3);
    }
    expect(Math.abs(N.drone.rotors[0]! - R.flight.state.rotor[0]! / hoverOmegaOf(R.flight.af))).toBeLessThan(1e-12);
    expect(Math.abs(N.sticks.throttle - (R.radio.throttle + 1) / 2)).toBeLessThan(1e-12);
    // (its wash: the mean of each rotor's rise — a fall heard as none)
    const keep = Array.from(R.flight.state.air.noise);
    R.flight.state.air.noise.set([0.4, -0.2, 0.2, 0]);
    expect(c.droneNet()!.drone.wash).toBeCloseTo(0.15, 12);
    R.flight.state.air.noise.set(keep);
    R.radio.pitch = 0.4;
    R.radio.roll = -0.3;
    R.radio.yaw = 0.2;
    N = c.droneNet()!;
    expect(N.sticks.pitch).toBeCloseTo(-0.4, 12);
    expect(N.sticks.roll).toBeCloseTo(-0.3, 12);
    expect(N.sticks.yaw).toBeCloseTo(0.2, 12);
    // (the sample made of it — as the session sends it — bounded, read back as the drone)
    const s = decodeCraft(
      encodeCraft(sample({ kind: kindIndex("drone"), flags: F_ARMED, vis: { ...emptyVisual(), ...N.sticks, drone: N.drone } })),
    )!;
    expect(kindOf(s.kind)).toBe("drone");
    s.vis.drone!.rotors.forEach((x, i) => expect(Math.abs(x - N.drone.rotors[i]!)).toBeLessThanOrEqual(0.5e-4));
    // (its wash the rotors' mean as their voices hear it: each one's rise, never below 0)
    const w = Array.from(R.flight.state.air.noise);
    expect(N.drone.wash).toBeCloseTo(w.reduce((a, x) => a + Math.max(0, x), 0) / 4, 12);
    expect(N.drone.wash).toBeGreaterThanOrEqual(0);
    // (left for the jet: none to send)
    run.c.droneLeave?.();
  });

  test("a whoop flown: its airframe's index sent", () => {
    const { run, d } = taken();
    run.c.s.dronePreset = "whoop-65" as never;
    d.relaunch();
    run.fly(0.2);
    expect(run.c.droneNet()!.drone.preset).toBe(AIRFRAME_PRESETS.indexOf(WHOOP_65));
    expect(droneAirframeOf(run.c.droneNet()!.drone)).toBe(WHOOP_65);
  });
});

describe("a room's drone race (DS11)", () => {
  const course = courseById("bourget")!;
  const m = (o: Partial<Match> = {}): Match => ({
    id: "0-1",
    mode: "drone",
    def: "bourget",
    host: 0,
    start: 100,
    rules: { ...DEFAULT_RULES },
    pilots: [0, 1, 2, 3],
    teams: {},
    ...o,
  });

  test("its course the drone's; its four pilots abreast, apart; no aeroplane's start or challenge", () => {
    expect(droneCourseOf(m())).toBe(course);
    expect(droneCourseOf(m({ def: "nowhere" }))).toBeNull();
    expect(droneCourseOf(m({ mode: "race", def: "bourget" }))).toBeNull();
    expect(challengeOf(m())).toBeNull();
    expect(scenarioOf(m())).toBeNull();
    expect(spawnOf(m(), 0)).toBeNull();
    const L = [0, 1, 2, 3].map(droneLane);
    expect(L[0]).toBe(0);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(Math.abs(L[i]! - L[j]!)).toBeGreaterThanOrEqual(2);
    for (const x of L) expect(Math.abs(x)).toBeLessThanOrEqual(4);
  });

  test("a result confirmed: its laps the course's, each a time, their sum the total said — else not", () => {
    const laps = [30.12, 28.5, 29.01];
    const sum = 30.12 + 28.5 + 29.01;
    expect(confirmDroneResult(course, sum, laps)).toBe(true);
    expect(confirmDroneResult(course, sum + 0.005, laps)).toBe(true);
    expect(confirmDroneResult(course, sum - 0.5, laps)).toBe(false);
    expect(confirmDroneResult(course, sum + 0.5, laps)).toBe(false);
    expect(confirmDroneResult(course, 58.62, [30.12, 28.5])).toBe(false);
    expect(confirmDroneResult(course, sum, [30.12, 28.5, 29.01, 0])).toBe(false);
    expect(confirmDroneResult(course, 28.5, [30.12, -30.12, 28.5])).toBe(false);
    expect(confirmDroneResult(course, 0, [0, 0, 0])).toBe(false);
    expect(confirmDroneResult(course, Number.NaN, laps)).toBe(false);
    expect(confirmDroneResult(course, sum, "30,28,29")).toBe(false);
    expect(confirmDroneResult(course, sum, [30.12, "28.5", 29.01])).toBe(false);
    expect(confirmDroneResult(course, Number.POSITIVE_INFINITY, [30.12, 28.5, Number.POSITIVE_INFINITY])).toBe(false);
  });

  test("its ranking the fastest first, not finished last; over when everyone told, else at its limit", () => {
    const S = new ScoreSheet(m({ pilots: [0, 1, 2] }));
    for (const s of [0, 1, 2]) S.row(s);
    expect(S.over(150)).toBeNull();
    S.apply({ kind: "result", slot: 1, value: 80.25, medal: null });
    S.apply({ kind: "result", slot: 2, value: DNF_S, medal: null });
    expect(S.over(150)).toBeNull();
    S.apply({ kind: "result", slot: 0, value: 79.5, medal: null });
    expect(S.ranking().map((r) => r.slot)).toEqual([0, 1, 2]);
    expect(S.over(150)?.why).toBe("done");
    expect(new ScoreSheet(m()).over(100 + DEFAULT_RULES.limit + 1)?.why).toBe("time");
    expect(new ScoreSheet(m()).over(99)).toBeNull();
    // (its lines: to the hundredth; not finished)
    const r = S.ranking();
    expect(rankingLine("drone", r[0]!)).toBe("79.50 s");
    expect(rankingLine("drone", r[2]!)).toBe("not finished");
    expect(rankingLine("drone", { ...r[0]!, result: null })).toBe("not finished");
  });

  test("each pilot set down in his lane: 2 m right of the start for the second, disarmed", () => {
    const { run } = taken();
    const c = run.c;
    expect(c.droneRaceStart("bourget", droneLane(1))).toMatch(/start gate/);
    const R = c.droneRun!;
    const D = Math.PI / 180;
    const h = course.start.hdg * D;
    const dn = (R.home.lat / D - course.start.lat) * D * 6_371_008.8,
      de = (R.home.lon / D - course.start.lon) * D * 6_371_008.8 * Math.cos(course.start.lat * D);
    // (to the right of its heading: east·cos h − north·sin h)
    expect(de * Math.cos(h) - dn * Math.sin(h)).toBeCloseTo(2, 2);
    expect(de * Math.sin(h) + dn * Math.cos(h)).toBeCloseTo(0, 2);
    expect(R.flight.fc.arming.armed).toBe(false);
    // (the first in the middle: on the start itself)
    c.droneRaceStart("bourget", droneLane(0));
    expect(Math.abs(R.home.lat / D - course.start.lat)).toBeLessThan(1e-9);
    expect(Math.abs(R.home.lon / D - course.start.lon)).toBeLessThan(1e-9);
  });
});
