// DS10 — the race's demonstration pilot (drone/racepilot.ts): the sticks it asks are the controller's own curves inverted, and
// flying the real drone (drone/flight.ts: Betaflight's controller at 8 kHz, the physics, the ground) through the radio alone it
// flies a course's three laps, every gate passed inside its frame, judged by the race's judge (drone/race.ts) — the chain the
// game's demonstration and its e2e fly.
import { describe, expect, test } from "bun:test";
import { gameFcConfig, idleRadio } from "../src/drone/fc/controller";
import { maxRate, setpointRate } from "../src/drone/fc/rates";
import { DroneFlight } from "../src/drone/flight";
import { CINEWHOOP_3, FPV5_FREESTYLE } from "../src/drone/presets";
import { enuAt, type GateFrame, gateFrame, type RaceEvent, type RaceGate, RaceJudge, type V3 } from "../src/drone/race";
import {
  angleStick,
  climbWant,
  cruiseSpeed,
  DEMO_STYLE,
  hoverStep,
  isLow,
  levelAccel,
  RacePilot,
  throttleFor,
  verticalAccel,
  yawRateFor,
  yawStick,
} from "../src/drone/racepilot";
import type { Airframe } from "../src/drone/airframe";

const D = Math.PI / 180;
const LAT = 48.9606,
  LON = 2.4419;
const GROUND = 62;

const gateAt = (east: number, north: number, hdg: number, o: Partial<RaceGate> = {}): RaceGate => ({
  lat: LAT + north / 111_200,
  lon: LON + east / (111_320 * Math.cos(LAT * D)),
  agl: 2,
  hdg,
  w: 2,
  h: 2,
  ...o,
});

describe("the sticks it asks: the controller's curves inverted", () => {
  test("the Angle target of the stick found is the tilt asked, on the player's rates and deadband", () => {
    for (const tweak of [
      (c: ReturnType<typeof gameFcConfig>) => c,
      (c: ReturnType<typeof gameFcConfig>) => {
        c.rates.axes[0].expo = 0.7;
        c.rates.axes[1].expo = 0.7;
        c.rx.deadband = 10;
        c.pid.angleLimit = 45;
        return c;
      },
    ]) {
      const fc = tweak(gameFcConfig());
      for (const axis of [0, 1] as const)
        for (const deg of [-30, -5, 0, 2, 17, 40]) {
          const s = angleStick(fc, axis, deg);
          const want = Math.min(Math.abs(deg), fc.pid.angleLimit) * Math.sign(deg);
          // (the controller's own reading: the stick past its deadband, through its rates, over the full stick's)
          const db = (fc.rx.deadband * 2) / 1000;
          const c = Math.abs(s) < db ? 0 : (s - Math.sign(s) * db) / (1 - db);
          const got = (fc.pid.angleLimit * setpointRate(fc.rates, axis, c)) / maxRate(fc.rates, axis);
          expect(got).toBeCloseTo(want, 1);
        }
    }
  });

  test("the yaw stick's rate is the rate asked; past the full stick's, full", () => {
    const fc = gameFcConfig();
    for (const r of [-200, -10, 0, 45, 300]) expect(setpointRate(fc.rates, 2, yawStick(fc, r))).toBeCloseTo(r, 0);
    expect(yawStick(fc, 5000)).toBe(1);
    expect(yawStick(fc, -5000)).toBe(-1);
  });
});

/** The course of the test: four gates on a 50 × 30 m rectangle's sides, flown anticlockwise, one of them high. */
function course(): GateFrame[] {
  return [gateAt(0, -15, 90), gateAt(25, 0, 0, { agl: 4 }), gateAt(0, 15, 270), gateAt(-25, 0, 180)].map((g) => gateFrame(g, GROUND));
}

/** The drone set down behind the start gate, armed, flown by the pilot until the laps are done or the time runs out. */
function race(af: Airframe, laps: number, maxS: number) {
  const fc = gameFcConfig();
  const start = { lat: (LAT - 15 / 111_200) * D, lon: (LON - 8 / (111_320 * Math.cos(LAT * D))) * D, heading: 90 * D };
  const d = new DroneFlight(af, () => GROUND, start, fc);
  const r = idleRadio();
  const dt = 1 / 60;
  for (let i = 0; i < 330; i++) d.advance(dt, r);
  r.switches.arm = true;
  for (let i = 0; i < 10; i++) d.advance(dt, r);
  expect(d.fc.arming.armed).toBe(true);
  const gates = course();
  const J = new RaceJudge(gates, laps);
  const P = new RacePilot(fc, DEMO_STYLE);
  const ev: RaceEvent[] = [];
  let t = 0;
  let p = d.position();
  let lowest = Infinity;
  let impacts = 0;
  while (J.status !== "done" && t < maxS) {
    const g = d.geodetic();
    const k = J.next;
    const after = gates[(k + 1) % gates.length]!;
    P.fly(
      { p, v: d.velocity(), axes: d.axes(), lat: g.lat, lon: g.lon, gate: gates[k]!, after, agl: d.heightOverGround() ?? undefined },
      dt,
      r,
    );
    d.advance(dt, r);
    const q = d.position();
    ev.push(...J.step(t, p, t + dt, q));
    t += dt;
    p = q;
    if (t > 2) lowest = Math.min(lowest, d.heightOverGround() ?? 0);
    // (an impact once in the air: none — the take-off's own leaving of the ground not one)
    const im = d.takeEvents().impact;
    if (t > 2 && im > 0) impacts++;
  }
  return { J, ev, t, lowest, impacts, hits: d.hits.count };
}

describe("the demonstration flies the course: three laps, every gate inside its frame", () => {
  test("the 5″: the start, every gate in order, three laps, none missed, off the ground throughout", () => {
    const { J, ev, lowest, impacts, hits } = race(FPV5_FREESTYLE, 3, 90);
    expect(J.status).toBe("done");
    expect(ev.filter((e) => e.kind === "miss")).toEqual([]);
    expect(ev.filter((e) => e.kind === "gate").length).toBe(3 * 3);
    expect(J.laps.length).toBe(3);
    // (a 160 m lap at a beginner's 7 m/s and its turns: 20–40 s)
    for (const l of J.laps) {
      expect(l).toBeGreaterThan(15);
      expect(l).toBeLessThan(40);
    }
    // (laps alike: the same line flown — the ghost's worth)
    expect(Math.max(...J.laps.slice(1)) - Math.min(...J.laps.slice(1))).toBeLessThan(1.5);
    expect(lowest).toBeGreaterThan(0.5);
    expect(impacts).toBe(0);
    expect(hits).toBe(0);
  });

  test("another drone flies it too (the cinewhoop: its own hover found)", () => {
    const { J, ev } = race(CINEWHOOP_3, 1, 60);
    expect(J.status).toBe("done");
    expect(ev.filter((e) => e.kind === "miss")).toEqual([]);
  });

  test("witness: without its height loop (the hover left at its seed, too low) it does not make the course", () => {
    const P = new RacePilot(gameFcConfig(), DEMO_STYLE);
    // (a pilot whose hover is pinned under the drone's: it sinks — the integral is what holds the gates' heights)
    P.hover = 0.12;
    const orig = P.fly.bind(P);
    P.fly = (i, _dt, r) => {
      P.hover = 0.12;
      return orig(i, 0, r);
    };
    const fc = gameFcConfig();
    const start = { lat: (LAT - 15 / 111_200) * D, lon: (LON - 8 / (111_320 * Math.cos(LAT * D))) * D, heading: 90 * D };
    const d = new DroneFlight(FPV5_FREESTYLE, () => GROUND, start, fc);
    const r = idleRadio();
    for (let i = 0; i < 330; i++) d.advance(1 / 60, r);
    r.switches.arm = true;
    const gates = course();
    const J = new RaceJudge(gates, 1);
    let p = d.position();
    for (let t = 0; t < 30 && J.status !== "done"; t += 1 / 60) {
      const g = d.geodetic();
      P.fly({ p, v: d.velocity(), axes: d.axes(), lat: g.lat, lon: g.lon, gate: gates[J.next]!, after: null }, 1 / 60, r);
      d.advance(1 / 60, r);
      const q = d.position();
      J.step(t, p, t + 1 / 60, q);
      p = q;
    }
    expect(J.status).not.toBe("done");
  });
});

describe("its laws, at their bounds", () => {
  test("the cruise: full far off; into a sharp turn slower near the gate, never under 45 %; behind the plane 3 m/s at most", () => {
    expect(cruiseSpeed(10, 30, null)).toBe(10);
    // (a straight on: no slowing)
    expect(cruiseSpeed(10, 3, 1)).toBeCloseTo(10, 9);
    // (a U-turn after it: 45 % at the gate, full 13 m out and beyond, in between in proportion)
    expect(cruiseSpeed(10, 3, -1)).toBeCloseTo(4.5, 9);
    expect(cruiseSpeed(10, 1, -1)).toBeCloseTo(4.5, 9);
    expect(cruiseSpeed(10, 8, -1)).toBeCloseTo(7.25, 9);
    expect(cruiseSpeed(10, 13, -1)).toBeCloseTo(10, 9);
    expect(cruiseSpeed(10, 40, -1)).toBeCloseTo(10, 9);
    // (a right angle: 55 % at the gate)
    expect(cruiseSpeed(10, 2, 0)).toBeCloseTo(5.5, 9);
    expect(cruiseSpeed(10, -1, null)).toBe(3);
    expect(cruiseSpeed(2, -1, null)).toBe(2);
    expect(cruiseSpeed(10, 0, null)).toBe(10);
  });

  test("low: under a metre, or a sink reaching it within 0.6 s; a climb does not lift it out; its height unknown, never", () => {
    expect(isLow(0.5, 0)).toBe(true);
    expect(isLow(1.5, 0)).toBe(false);
    expect(isLow(2, -2)).toBe(true);
    expect(isLow(2, -1)).toBe(false);
    expect(isLow(0.8, 1)).toBe(true);
    expect(isLow(undefined, -9)).toBe(false);
  });

  test("the level acceleration: the speed's error times 1.6; past the tilt's, capped, its direction kept", () => {
    expect(levelAccel(3, -1, 1, 0, 38)).toEqual([3.2, -1.6]);
    const [ae, an] = levelAccel(20, 15, 0, 0, 30);
    expect(Math.hypot(ae, an)).toBeCloseTo(9.80665 * Math.tan(Math.PI / 6), 9);
    expect(ae / an).toBeCloseTo(20 / 15, 9);
  });

  test("the climb wanted: in proportion, up 2.5 m/s at most, down 1.5 — 0.8 within 3 m of the ground", () => {
    expect(climbWant(1, 10)).toBeCloseTo(1.2, 9);
    expect(climbWant(9, 10)).toBe(2.5);
    expect(climbWant(-9, 10)).toBe(-1.5);
    expect(climbWant(-9, undefined)).toBe(-1.5);
    expect(climbWant(-9, 2)).toBe(-0.8);
    expect(climbWant(-0.5, 2)).toBeCloseTo(-0.6, 9);
  });

  test("the vertical acceleration: the climb's error times 2.2, within −4…6; low, at least the floor's", () => {
    expect(verticalAccel(1, 0, null)).toBeCloseTo(2.2, 9);
    expect(verticalAccel(9, 0, null)).toBe(6);
    expect(verticalAccel(-9, 0, null)).toBe(-4);
    // (low at 0.2 m sinking 1 m/s, a sink asked: the floor's 2·0.8 + 2.2 instead)
    expect(verticalAccel(-1, -1, 0.2)).toBeCloseTo(3.8, 9);
    // (low, a stronger climb asked: the climb's)
    expect(verticalAccel(2.5, 0, 0.9)).toBeCloseTo(5.5, 9);
  });

  test("the yaw rate: 2.2 times the heading's error, the short way, ±240 °/s at most", () => {
    expect(yawRateFor(0.1)).toBeCloseTo(0.22 / D, 9);
    expect(yawRateFor(2 * Math.PI - 0.1)).toBeCloseTo(-0.22 / D, 6);
    expect(yawRateFor(3)).toBe(240);
    expect(yawRateFor(-3)).toBe(-240);
  });

  test("the hover's integral: the climb's error over time, within 0.12…0.8; no time, unchanged", () => {
    expect(hoverStep(0.3, 1, 0.5)).toBeCloseTo(0.35, 9);
    expect(hoverStep(0.79, 1, 1)).toBe(0.8);
    expect(hoverStep(0.13, -1, 1)).toBe(0.12);
    expect(hoverStep(0.3, 1, 0)).toBe(0.3);
    expect(hoverStep(0.3, 1, Number.NaN)).toBe(0.3);
  });

  test("the throttle: the hover's level; the thrust over the tilt's cosine (half at most) and g + az over g (a fifth at least)", () => {
    expect(throttleFor(0.3, 9.80665, 0)).toBeCloseTo(0.3, 9);
    expect(throttleFor(0.3, 2 * 9.80665, Math.PI / 3)).toBeCloseTo(0.3 * Math.sqrt(4), 9);
    expect(throttleFor(0.3, 9.80665, 1.4)).toBeCloseTo(0.3 * Math.sqrt(2), 9);
    expect(throttleFor(0.3, 0, 0)).toBeCloseTo(0.3 * Math.sqrt(0.2), 9);
    expect(throttleFor(0.9, 3 * 9.80665, 0)).toBe(0.95);
    expect(throttleFor(0.05, 9.80665, 0)).toBe(0.05);
    expect(throttleFor(0.04, 9.80665, 0)).toBe(0.05);
  });
});

describe("its nose", () => {
  test("turned to where it goes: the yaw stick right for a gate to the east, left for one to the west — the nose north", () => {
    const here = gateFrame(gateAt(0, 0, 0), GROUND).c;
    const { e, n, u } = enuAt(LAT * D, LON * D);
    const yawTo = (east: number) => {
      const P = new RacePilot(gameFcConfig());
      const gate = gateFrame(gateAt(east, 0, east > 0 ? 90 : 270), GROUND);
      const r = idleRadio();
      P.fly({ p: here, v: [0, 0, 0], axes: [n, e.map((x) => -x), u], lat: LAT * D, lon: LON * D, gate, after: null, agl: 2 }, 1 / 60, r);
      return r.yaw;
    };
    expect(yawTo(30)).toBeGreaterThan(0.2);
    expect(yawTo(-30)).toBeLessThan(-0.2);
  });
});

describe("where it aims", () => {
  // (a gate on plain axes: its way +x, its right +y, its up +z; 2 m wide)
  const G: GateFrame = { c: [100, 200, 300], n: [1, 0, 0], r: [0, 1, 0], u: [0, 0, 1], w: 2, h: 2, agl: 2 };
  const P = new RacePilot(gameFcConfig());
  const aimFrom = (p: V3) =>
    P.aim({
      p,
      v: [0, 0, 0],
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      lat: 0,
      lon: 0,
      gate: G,
      after: null,
    });
  test("far before it: 10 m before its centre at most; nearer, 45 % of the way; off its axis, out farther to line up", () => {
    expect(aimFrom([40, 200, 300])).toEqual([90, 200, 300]);
    expect(aimFrom([90, 200, 300])).toEqual([95.5, 200, 300]);
    // (8 m before it, 10 m aside: 6 m out, not 3.6)
    expect(aimFrom([92, 190, 300])).toEqual([94, 200, 300]);
  });
  test("at its plane: 3 m past its centre", () => {
    expect(aimFrom([99, 200.5, 300])).toEqual([103, 200, 300]);
  });
  test("past its plane outside its frame: round its side, 6 m before it, 3 m beside its centre — on the side it is", () => {
    expect(aimFrom([103, 205, 300])).toEqual([94, 203, 300]);
    expect(aimFrom([103, 195, 300])).toEqual([94, 197, 300]);
  });
});
