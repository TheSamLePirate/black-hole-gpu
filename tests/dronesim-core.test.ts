// The flown drone's pure core (PLAN-DRONE-SIM-AAA DS0): the rigid body, the motors, the props, the pack and the drags held to
// physics they must obey whatever the constants — hover at thrust = weight, free fall and terminal speed, the torque-free body's
// conserved momentum, the signs of the rotors' moments, the pack's sag, no NaN on any input. The airframe here is a TEST
// FIXTURE of round numbers, not a preset: the presets' sourced numbers have their own test (dronesim-presets.test.ts).
import { describe, expect, test } from "bun:test";
import { addBodyDrag, addRotorDrag } from "../src/drone/aero";
import { type Airframe, airframeProblems, quadX } from "../src/drone/airframe";
import { cellOcv, freshBattery, SOC_DEAD, stepBattery, terminalVoltage } from "../src/drone/battery";
import {
  angularMomentumWorld,
  defaultEnv,
  hoverDuty,
  kineticEnergy,
  newSimState,
  quatToMatrix,
  type SimEnv,
  stepDynamics,
} from "../src/drone/dynamics";
import { ktOf, type MotorOut, stepMotor, steadyOmega } from "../src/drone/motor";
import { type PropOut, propForces, staticKq, staticKt } from "../src/drone/prop";
import { CLEAN_5IN_IMU } from "../src/drone/sensors";

const DT = 0.0005;

function fixture(over: Partial<Airframe> = {}): Airframe {
  return {
    id: "test-fixture",
    family: "fpv5",
    mass: 0.6,
    inertia: [2e-3, 2e-3, 3.5e-3],
    rotors: quadX(0.22, 0.01),
    motor: { kv: 1900, rm: 0.08, i0: 1.2, jRotor: 1.5e-5, iMax: 0, accelMax: 0, decelMax: 0 },
    prop: { diameter: 0.127, ct: [0.12, -0.05, -0.08], cp: [0.06, -0.01, -0.04], reverse: 0.5 },
    battery: { cells: 6, capacityAh: 1.2, r0: 0.08, r1: 0.02, c1: 500, ocv: [3.3, 3.7, 3.8, 3.9, 4.2], mass: 0.2 },
    dragAreas: [0.006, 0.008, 0.015],
    rotorDrag: 1e-5,
    auxCurrent: 0.5,
    camera: { tiltDeg: 30, fovDeg: 110 },
    radius: 0.12,
    frameBelow: 0.02,
    imu: CLEAN_5IN_IMU,
    sources: {},
    ...over,
  };
}
const stiffPack = (af: Airframe): Airframe => ({ ...af, battery: { ...af.battery, r0: 0, r1: 0, ocv: [4, 4] } });
const env = (o: Partial<SimEnv> = {}): SimEnv => ({ ...defaultEnv(), ...o });
const run = (af: Airframe, s: ReturnType<typeof newSimState>, duty: number[], e: SimEnv, seconds: number) => {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) stepDynamics(af, s, duty, e, DT);
};

describe("airframe", () => {
  test("the fixture flies; bad airframes are named", () => {
    expect(airframeProblems(fixture())).toEqual([]);
    const bad = airframeProblems(
      fixture({ mass: Number.NaN, inertia: [1e-3, 1e-3, 5e-3], rotors: quadX(0.2).map((r) => ({ ...r, dir: 1 as const })) }),
    );
    expect(bad).toContain("mass");
    expect(bad).toContain("inertia (triangle inequality)");
    expect(bad).toContain("rotor spins (half each way)");
  });
  test("QUADX follows Betaflight's numbering: 1 RR, 2 FR, 3 RL, 4 FL; props in", () => {
    const r = quadX(0.22);
    expect(r.map((m) => [Math.sign(m.x), Math.sign(m.y), m.dir])).toEqual([
      [-1, -1, -1],
      [1, -1, 1],
      [-1, 1, 1],
      [1, 1, -1],
    ]);
    expect(Math.hypot(r[0]!.x - r[3]!.x, r[0]!.y - r[3]!.y)).toBeCloseTo(0.22, 12);
  });
});

describe("motor and prop", () => {
  const m = fixture().motor;
  const p = fixture().prop;
  const out: MotorOut = { omega: 0, current: 0, torque: 0 };
  test("a motor settles where its torque meets the prop's, from any step", () => {
    const kq = staticKq(p, 1.225);
    const want = steadyOmega(m, 0.5, 24, kq);
    for (const dt of [0.000125, 0.0005, 0.002]) {
      let w = 0;
      for (let t = 0; t < 1; t += dt) {
        const q = kq * w * w;
        w = stepMotor(m, w, 0.5, 24, q, w > 0 ? (2 * q) / w : 0, dt, out).omega;
      }
      expect(Math.abs(w - want) / want).toBeLessThan(1e-3);
    }
  });
  test("spin-up comes out of J, Rm, Kt and the load: tens of ms, slower down than up is not assumed", () => {
    const kq = staticKq(p, 1.225);
    const w0 = steadyOmega(m, 0.2, 24, kq);
    const w1 = steadyOmega(m, 1, 24, kq);
    let w = w0;
    let t = 0;
    while (w < w0 + 0.9 * (w1 - w0) && t < 1) {
      const q = kq * w * w;
      w = stepMotor(m, w, 1, 24, q, (2 * q) / w, DT, out).omega;
      t += DT;
    }
    expect(t).toBeGreaterThan(0.005);
    expect(t).toBeLessThan(0.2);
    // braking: the winding's current reverses (active braking) when the duty drops
    stepMotor(m, w1, 0, 24, kq * w1 * w1, 2 * kq * w1, DT, out);
    expect(out.current).toBeLessThan(0);
  });
  test("Kt from KV; thrust and torque scale as ω², fall with the advance ratio, never negative", () => {
    expect(ktOf(1000)).toBeCloseTo(60 / (2 * Math.PI * 1000), 12);
    const o: PropOut = { thrust: 0, torque: 0, dqdw: 0, j: 0 };
    const t1 = propForces(p, 1000, 0, 1.225, o).thrust;
    const t2 = propForces(p, 2000, 0, 1.225, o).thrust;
    expect(t2 / t1).toBeCloseTo(4, 10);
    expect(t1).toBeCloseTo(staticKt(p, 1.225) * 1e6, 8);
    const climbing = propForces(p, 2000, 20, 1.225, o).thrust;
    expect(climbing).toBeLessThan(t2);
    expect(propForces(p, 2000, 500, 1.225, o).thrust).toBe(0);
    expect(propForces(p, 0, 10, 1.225, o).thrust).toBe(0);
    expect(propForces(p, 2000, -30, 1.225, o).thrust).toBeCloseTo(t2, 10);
  });
});

describe("drags", () => {
  test("the body's drag opposes the air's velocity; along an axis it is ½ρ·CdA·v²; blends between axes", () => {
    const cda = [0.006, 0.008, 0.015] as const;
    const f = new Float64Array(3);
    addBodyDrag(cda, 10, 0, 0, 1.2, f);
    expect(f[0]!).toBeCloseTo(-0.5 * 1.2 * 0.006 * 100, 12);
    f.fill(0);
    addBodyDrag(cda, 0, 0, -10, 1.2, f);
    expect(f[2]!).toBeCloseTo(0.5 * 1.2 * 0.015 * 100, 12);
    f.fill(0);
    addBodyDrag(cda, 3, -4, 5, 1.2, f);
    const s = Math.hypot(3, -4, 5);
    // antiparallel: f × v = 0 and f · v < 0
    expect(Math.hypot(f[1]! * 5 - f[2]! * -4, f[2]! * 3 - f[0]! * 5, f[0]! * -4 - f[1]! * 3)).toBeLessThan(1e-12);
    expect(f[0]! * 3 + f[1]! * -4 + f[2]! * 5).toBeLessThan(0);
    const area = (0.006 * 3 + 0.008 * 4 + 0.015 * 5) / s;
    expect(Math.hypot(f[0]!, f[1]!, f[2]!)).toBeCloseTo(0.5 * 1.2 * area * s * s, 12);
    f.fill(0);
    addBodyDrag(cda, 0, 0, 0, 1.2, f);
    expect(Array.from(f)).toEqual([0, 0, 0]);
  });
  test("a rotor's drag is in its plane, against the hub's speed, in proportion to its spin", () => {
    const f = new Float64Array(3);
    addRotorDrag(1e-5, 2000, 10, -5, f);
    expect(Array.from(f)).toEqual([-1e-5 * 2000 * 10, 1e-5 * 2000 * 5, 0]);
    f.fill(0);
    addRotorDrag(1e-5, -50, 10, 0, f);
    expect(Math.hypot(f[0]!, f[1]!, f[2]!)).toBe(0); // a reversed rotor (never: ω ≥ 0) drags nothing
  });
});

describe("battery", () => {
  const b = fixture().battery;
  test("sags under current, recovers at rest, counts its charge", () => {
    const s = freshBattery(b);
    expect(s.voltage).toBeCloseTo(6 * 4.2, 10);
    for (let k = 0; k < 10_000; k++) stepBattery(b, s, 60, 0.001);
    expect(s.usedMah).toBeCloseTo((60 * 10 * 1000) / 3600, 6);
    const loaded = s.voltage;
    expect(loaded).toBeLessThan(6 * 4.2 - 60 * b.r0);
    for (let k = 0; k < 30_000; k++) stepBattery(b, s, 0, 0.001);
    expect(s.voltage).toBeGreaterThan(loaded + 60 * b.r0);
    expect(terminalVoltage(b, s, 0)).toBeCloseTo(s.voltage, 10);
  });
  test("its state says the current drawn; a pack without a polarisation branch (c1 = 0) sags by r1 at once", () => {
    const s = freshBattery(b);
    stepBattery(b, s, 42, 0.001);
    expect(s.current).toBe(42);
    const flat = { ...b, c1: 0 };
    const f = freshBattery(flat);
    stepBattery(flat, f, 50, 0.001);
    expect(f.vRc).toBeCloseTo(50 * b.r1, 12);
  });
  test("a pack with its polarisation branch sags behind the current: two thirds of r1's share after its time constant", () => {
    const s = freshBattery(b);
    const tau = b.r1 * b.c1;
    expect(tau).toBeGreaterThan(0.1);
    stepBattery(b, s, 50, tau / 1000);
    expect(s.vRc).toBeLessThan(0.01 * 50 * b.r1);
    for (let k = 1; k < 1000; k++) stepBattery(b, s, 50, tau / 1000);
    expect(s.vRc / (50 * b.r1)).toBeCloseTo(1 - Math.exp(-1), 6);
  });
  test("empty is empty: past 0 % the voltage collapses to nothing by −SOC_DEAD, where the charge stops; the voltage ≥ 0", () => {
    const s = freshBattery(b, 0.01);
    for (let t = 0; t < 100; t += 0.01) stepBattery(b, s, 200, 0.01);
    expect(s.soc).toBe(-SOC_DEAD);
    expect(s.voltage).toBe(0);
    // (half way into the collapse: half the empty cell's voltage, rested)
    expect(cellOcv(b, -SOC_DEAD / 2)).toBeCloseTo(b.ocv[0]! / 2, 9);
    // (the witness of 10 Dec 2026: before, an « empty » pack held its last 3.0 V a cell for ever)
    expect(cellOcv(b, -SOC_DEAD)).toBe(0);
  });
});

describe("rigid body", () => {
  test("hover: at the duty that makes thrust = weight, the drone stays put and level", () => {
    const af = stiffPack(fixture());
    const e = env();
    const s = newSimState(af);
    const h = hoverDuty(af, e, s.battery.voltage);
    s.rotor.fill(h.omega);
    const duty = [h.duty, h.duty, h.duty, h.duty];
    run(af, s, duty, e, 3);
    expect(Math.abs(s.p[2]!)).toBeLessThan(0.01);
    expect(Math.hypot(s.v[0]!, s.v[1]!, s.v[2]!)).toBeLessThan(0.005);
    expect(Math.hypot(s.w[0]!, s.w[1]!, s.w[2]!)).toBeLessThan(1e-9);
    expect(h.thrustToWeight).toBeGreaterThan(1);
  });
  test("free fall: −g at first, then the terminal speed of the drag area seen from below", () => {
    const af = fixture();
    const e = env();
    const s = newSimState(af);
    stepDynamics(af, s, [0, 0, 0, 0], e, DT);
    expect(s.v[2]! / DT).toBeCloseTo(-e.g, 6);
    run(af, s, [0, 0, 0, 0], e, 40);
    const vt = Math.sqrt((2 * af.mass * e.g) / (e.rho * af.dragAreas[2]));
    expect(-s.v[2]! / vt).toBeCloseTo(1, 3);
    // the specific force an accelerometer reads at terminal speed: +g along the body's z (drag holds it up)
    expect(s.accel[2]!).toBeCloseTo(e.g, 2);
  });
  test("torque-free: the world angular momentum and the energy are kept (no air, no gravity, rotors still)", () => {
    const af = fixture({ inertia: [2e-3, 3e-3, 4.5e-3] });
    const e = env({ rho: 0, g: 0 });
    const s = newSimState(af);
    s.w.set([3, -7, 11]);
    const l0 = Float64Array.from(angularMomentumWorld(af, s, new Float64Array(3)));
    const k0 = kineticEnergy(af, s);
    run(af, s, [0, 0, 0, 0], e, 10);
    const l1 = angularMomentumWorld(af, s, new Float64Array(3));
    const ln = Math.hypot(...l0);
    // measured 10 Dec 2026: ΔL/L 3.4e-7, ΔE/E ~1e-13 at 0.5 ms over 10 s (first-order Euler: 3e-2)
    expect(Math.hypot(l1[0]! - l0[0]!, l1[1]! - l0[1]!, l1[2]! - l0[2]!) / ln).toBeLessThan(1e-6);
    expect(Math.abs(kineticEnergy(af, s) - k0) / k0).toBeLessThan(1e-9);
    expect(Math.hypot(s.q[0]!, s.q[1]!, s.q[2]!, s.q[3]!)).toBeCloseTo(1, 12);
  });
  test("the rotors' moments have their signs: left side faster rolls right (+x), CCW rotors faster yaw the frame clockwise (−z), front faster pitches up (−y in FLU)", () => {
    const af = stiffPack(fixture());
    const e = env({ g: 0 });
    const h = hoverDuty(af, e.g ? e : env(), 24);
    const tryDuty = (d: number[]) => {
      const s = newSimState(af);
      s.rotor.fill(h.omega);
      run(af, s, d, e, 0.05);
      return Array.from(s.w);
    };
    const b = h.duty;
    const roll = tryDuty([b, b, b * 1.1, b * 1.1]);
    expect(roll[0]!).toBeGreaterThan(0);
    const yaw = tryDuty([b, b * 1.1, b * 1.1, b]);
    expect(yaw[2]!).toBeLessThan(0);
    const pitch = tryDuty([b, b * 1.1, b, b * 1.1]);
    expect(pitch[1]!).toBeLessThan(0);
  });
  test("tilted at full duty the drone accelerates along its thrust (open loop: no controller, so only the first instants)", () => {
    const af = fixture();
    const e = env();
    const s = newSimState(af);
    // 45° nose down (rotate about +y in FLU by +45°: nose down)
    s.q.set([Math.cos(Math.PI / 8), 0, Math.sin(Math.PI / 8), 0]);
    const m = quatToMatrix(s.q, new Float64Array(9));
    expect(m[0]!).toBeCloseTo(Math.SQRT1_2, 10);
    s.rotor.fill(3000);
    stepDynamics(af, s, [1, 1, 1, 1], e, DT);
    const v0 = Float64Array.from(s.v);
    stepDynamics(af, s, [1, 1, 1, 1], e, DT);
    const thrust = s.thrust.reduce((a, b) => a + b, 0); // the thrust this step used
    const ax = (s.v[0]! - v0[0]!) / DT;
    const az = (s.v[2]! - v0[2]!) / DT;
    expect(ax / ((thrust * Math.SQRT1_2) / af.mass)).toBeCloseTo(1, 2);
    expect(az).toBeCloseTo((thrust * Math.SQRT1_2) / af.mass - e.g, 0);
  });
  test("wind: a still drone in a wind is pushed downwind", () => {
    const af = fixture();
    const e = env({ wind: Float64Array.of(10, 0, 0) });
    const s = newSimState(af);
    run(af, s, [0, 0, 0, 0], e, 0.5);
    expect(s.v[0]!).toBeGreaterThan(0);
  });
  test("no NaN, whatever the input", () => {
    const af = fixture();
    const e = env();
    const s = newSimState(af);
    const inputs = [Number.NaN, Number.POSITIVE_INFINITY, -1, 2, 1e9, -1e9, 0.5];
    for (let k = 0; k < 2000; k++) {
      const d = [0, 1, 2, 3].map((i) => inputs[(k + i * 3) % inputs.length]!);
      stepDynamics(af, s, d, e, DT);
    }
    s.w.set([1e3, -1e3, 1e3]);
    run(af, s, [1, 0, 1, 0], e, 1);
    const all = [...s.p, ...s.v, ...s.q, ...s.w, ...s.rotor, ...s.current, ...s.thrust, s.battery.voltage, s.battery.soc];
    expect(all.every(Number.isFinite)).toBe(true);
    expect(Math.min(...s.rotor)).toBeGreaterThanOrEqual(0);
  });
});
