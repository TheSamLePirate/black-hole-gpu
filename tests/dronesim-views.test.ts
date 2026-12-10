import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { DRONE_CHASE, DRONE_CHASE_LAG_S, droneHeading, easeHeading } from "../src/controller/droneflight";
import { ourGroundPose } from "../src/game/place";

import { setGroundRelief } from "../src/system/our-surface";
import { VESSELS } from "../src/vessels";
import { flight, resetFlights, type Run } from "./helpers/flight";

// PLAN-DRONE-SIM-AAA DS2d: the flown drone's outside views on the world's horizon. A quad rolls and flips through 360°: its chase
// (behind it along its eased way, above it) and its orbit keep the horizon level whatever its attitude — a view fixed to its frame
// (its nose looking back) rolls with it, the witness —; the chase eases on its turns (DRONE_CHASE_LAG_S); the fly-by stands at a drone's
// distance. Flown by the real controller (tests/helpers/flight.ts), as dronesim-game.

const EDWARDS = { lat: 34.905, lon: -117.884 };

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

function droneInTheAir(): Run {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.2);
  run.c.s.vessel = "drone";
  run.fly(0.2);
  const c = run.c;
  c.pilot.throttle = 0;
  run.fly(5.2);
  c.droneArm(true);
  run.fly(0.3);
  c.pilot.throttle = 0.6;
  run.fly(1.2);
  c.pilot.throttle = 0.35;
  return run;
}

/** Frames of 1/30 s as the page runs them: the flight step (flyShip), then the views' (stepMount — the harness flies only). */
function frames(run: Run, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    run.c.flyShip(1 / 30, null as never);
    run.c.stepMount(1 / 30);
  }
}

/** The drone banked `deg` about its nose, now (its spin stopped). */
function bank(run: Run, deg: number) {
  const st = run.c.droneRun!.flight.state;
  // (its heading kept: the roll composed onto its attitude, body x the nose)
  const a = (deg * Math.PI) / 360;
  const [w, x, y, z] = [st.q[0]!, st.q[1]!, st.q[2]!, st.q[3]!];
  const [bw, bx] = [Math.cos(a), Math.sin(a)];
  st.q.set([w * bw - x * bx, w * bx + x * bw, y * bw + z * bx, z * bw - y * bx]);
  st.w.fill(0);
}

describe("the drone's outside views keep the horizon", () => {
  test("banked 50°: its chase and its orbit level (the camera's right horizontal: no roll), a view fixed on its frame — the nose looking back — rolled (the witness)", () => {
    const run = droneInTheAir();
    const c = run.c;
    expect(c.droneRun!.flight.heightOverGround()!).toBeGreaterThan(2);
    for (const m of ["chase", "around", "rear"]) {
      c.s.shipMount = m;
      c.viewReset?.();
      frames(run, 1.5); // (past the views' blend, 1.2 s by default)
      bank(run, 50);
      frames(run, 1 / 30);
      // (the roll: the camera's right out of the horizontal — the chase looks a little down, 6.8°: its up is not the world's,
      // its right is level)
      // (the camera itself, as it is set in the world: the local up as it sees it — the mount's pose alone is not enough: it
      // can be level on a craft drawn elsewhere)
      const roll = run.c.droneViewRoll()!;
      if (m === "rear") expect(roll).toBeGreaterThan(35);
      else expect(roll).toBeLessThan(0.5);
    }
  });

  test("paused, its flight moved without its craft posed again: the views stay on the craft drawn (level), posed: level too", () => {
    const run = droneInTheAir();
    const c = run.c;
    c.s.shipMount = "chase";
    c.viewReset?.();
    frames(run, 1.5);
    c.s.animate = false;
    // (flyShip returns at once while paused — the craft not posed again: the views read its pose's axes, not the flight's; they
    // read the flight's before 10 Dec — the camera rolled 60° about a drone still level, e2e drone-model)
    bank(run, 60);
    for (let i = 0; i < 10; i++) c.stepMount(1 / 30);
    expect(c.droneViewRoll()!).toBeLessThan(0.5);
    // (posed again — the e2e's way to show a bank while paused —: the craft banked, the view level about it)
    c.dronePose(c.nowTime());
    for (let i = 0; i < 10; i++) c.stepMount(1 / 30);
    expect(c.droneViewRoll()!).toBeLessThan(0.5);
    const [, , up] = c.droneRun!.view.axes;
    expect(Math.acos(up[2]) * (180 / Math.PI)).toBeGreaterThan(55);
    c.s.animate = true;
  });

  test("the chase sits behind the drone's way, above it, at its distance", () => {
    const run = droneInTheAir();
    const c = run.c;
    c.s.shipMount = "chase";
    c.viewReset?.();
    frames(run, 1);
    const R = c.droneRun!;
    const P = c.shipPose();
    const [f, l, u] = R.flight.localAxes();
    const eye = [0, 1, 2].map((k) => P.eye[0] * l[k]! + P.eye[1] * u[k]! + P.eye[2] * f[k]!);
    const [hx, hy] = R.view.h;
    // (behind along the heading, above: the craft's view distance's share)
    expect(eye[0]! * hx + eye[1]! * hy).toBeCloseTo(-DRONE_CHASE.back, 1);
    expect(eye[2]!).toBeCloseTo(DRONE_CHASE.up, 1);
    expect(VESSELS.drone.viewDist).toBeGreaterThan(0.5);
  });
});

describe("the chase eases on the drone's turns", () => {
  test("a 90° turn: 63 % of it after the lag's time, all of it after five; a U-turn without a jump", () => {
    const st = { h: [1, 0] as [number, number] };
    easeHeading(st, [0, 1], DRONE_CHASE_LAG_S);
    const a = Math.atan2(st.h[1], st.h[0]);
    expect(a / (Math.PI / 2)).toBeCloseTo(1 - Math.exp(-1), 6);
    for (let i = 0; i < 4; i++) easeHeading(st, [0, 1], DRONE_CHASE_LAG_S);
    expect(Math.atan2(st.h[1], st.h[0]) / (Math.PI / 2)).toBeGreaterThan(0.99);
    // (a U-turn: turned through a side, unit throughout)
    const u = { h: [1, 0] as [number, number] };
    for (let i = 0; i < 30; i++) {
      easeHeading(u, [-1, 1e-9], 1 / 60);
      expect(Math.hypot(...u.h)).toBeCloseTo(1, 9);
    }
    // (paused: no change)
    const p = { h: [0.6, 0.8] as [number, number] };
    easeHeading(p, [1, 0], 0);
    expect(p.h).toEqual([0.6, 0.8]);
  });

  test("its heading: the way when it moves, else the nose's, else the top's (nose straight down)", () => {
    expect(droneHeading([1, 0, 0], [0, 0, 1], [0, 5, 0])).toEqual([0, 1]);
    expect(droneHeading([1, 0, 0], [0, 0, 1], [0, 1, 0])).toEqual([1, 0]);
    expect(droneHeading([0, 0, -1], [0, 1, 0], [0, 0, 0])).toEqual([0, 1]);
    expect(droneHeading([0, 0, 1], [0, 0, 1], [0, 0, 0])).toBe(null);
  });
});
