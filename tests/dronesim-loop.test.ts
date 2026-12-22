// The flown drone in closed loop (PLAN-DRONE-SIM-AAA DS1): Betaflight's flight controller (each module bit for bit against the
// firmware, tests/dronesim-{rates,fc,pid,mixer,gyro,rc,arming}.test.ts) flying the 5-inch freestyle preset's physics (DS0).
// What a pilot sees: arming's refusals, a hover, the step responses on the three axes at the four loop rates, airmode's
// authority at zero throttle, Angle levelling, the crash flip's reversed motors and its disarm, launch control, a flip, the
// disarm stopping the motors, and the run's determinism. The bounds are the response's shape, not a tune: a broken sign, a
// missing term or a wrong rate fails them; the numbers themselves are compared with Betaflight's SITL on the same physics (DS1's
// bench, docs/analyse-drone-sim/).
import { describe, expect, test } from "bun:test";
import { ARMING_DISABLED } from "../src/drone/fc/arming";
import { DroneSim, defaultFcConfig, type FcConfig, idleRadio, type Radio } from "../src/drone/fc/controller";
import { REVERSAL_RAD_S } from "../src/drone/dynamics";
import { FPV5_FREESTYLE as af } from "../src/drone/presets";

const DEG = 180 / Math.PI;
/** the throttle stick that about holds the preset's hover (≈ 23 % of the stick, duty ≈ 0.25) */
const HOVER = -0.535;

/** Booted on a hand (the weight held), past the boot grace, armed: ready to fly. */
function armed(cfg: FcConfig = defaultFcConfig(), sensors = true): { s: DroneSim; r: Radio } {
  const s = new DroneSim(af, cfg, undefined, sensors);
  s.env.extForce = Float64Array.of(0, 0, af.mass * s.env.g);
  const r = idleRadio();
  s.run(5.2, r);
  r.switches.arm = true;
  s.run(0.1, r);
  return { s, r };
}

/** Armed, at hover throttle, released from the hand, settled. */
function hovering(cfg?: FcConfig, sensors = true): { s: DroneSim; r: Radio } {
  const { s, r } = armed(cfg, sensors);
  r.throttle = HOVER;
  s.run(0.3, r);
  s.env.extForce = undefined;
  s.run(0.5, r);
  return { s, r };
}

interface Step {
  target: number;
  rise: number;
  overshoot: number;
  settle: number;
  final: number;
}

/** A half-stick step on one axis from a hover: the filtered gyro's 10–90 % rise [ms], overshoot, ±5 % settling [ms]. The
 *  controller's own response: the gyro noiseless (the noisy flight has its tests — dronesim-sensors). */
function stepResponse(axis: 0 | 1 | 2, looptimeUs = 125): Step {
  const cfg = defaultFcConfig();
  cfg.looptimeUs = looptimeUs;
  const { s, r } = hovering(cfg, false);
  const key = (["roll", "pitch", "yaw"] as const)[axis];
  r[key] = 0.5;
  const n = Math.round(0.25 / s.dt);
  const g: number[] = [];
  for (let i = 0; i < n; i++) {
    s.step(r);
    g.push(s.fc.gyro.gyroADCf[axis]!);
  }
  const target = s.fc.rc.setpoint[axis]!;
  const sg = Math.sign(target);
  const y = g.map((v) => v * sg);
  const T = Math.abs(target);
  const i10 = y.findIndex((v) => v >= 0.1 * T);
  const i90 = y.findIndex((v) => v >= 0.9 * T);
  let last = 0;
  for (let i = 0; i < y.length; i++) if (Math.abs(y[i]! - T) > 0.05 * T) last = i;
  return {
    target,
    rise: (i90 - i10) * s.dt * 1000,
    overshoot: Math.max(...y) / T - 1,
    settle: last * s.dt * 1000,
    final: y[y.length - 1]! / T,
  };
}

describe("arming", () => {
  test("the boot grace, then the arm switch arms; the motors idle at the DShot idle", () => {
    const s = new DroneSim(af);
    s.env.extForce = Float64Array.of(0, 0, af.mass * s.env.g);
    const r = idleRadio();
    r.switches.arm = true;
    s.run(1, r);
    // the switch was on when the link came up: refused (NOT_DISARMED), and the arm switch must be cycled
    expect(s.fc.arming.armed).toBe(false);
    expect(s.fc.arming.reasons()).toContain("BOOT_GRACE_TIME");
    expect(s.fc.arming.reasons()).toContain("NOT_DISARMED");
    r.switches.arm = false;
    s.run(4.5, r);
    expect(s.fc.arming.reasons()).toEqual([]);
    r.switches.arm = true;
    s.run(0.05, r);
    expect(s.fc.arming.armed).toBe(true);
    // (at the DShot idle, 5.5 %, give or take what the PID makes of the gyro's noise)
    for (const d of s.fc.duty) {
      expect(d).toBeGreaterThanOrEqual(0.055);
      expect(d).toBeLessThan(0.075);
    }
  });

  test("tilted past the small angle (25°) or with the throttle up: refused, and the switch must be cycled", () => {
    const s = new DroneSim(af);
    s.env.extForce = Float64Array.of(0, 0, af.mass * s.env.g);
    s.env.extTorque = new Float64Array(3);
    const a = (30 * Math.PI) / 360;
    s.state.q.set([Math.cos(a), Math.sin(a), 0, 0]);
    const r = idleRadio();
    s.run(5.2, r);
    expect(s.fc.arming.flags & ARMING_DISABLED.ANGLE).toBe(ARMING_DISABLED.ANGLE);
    r.switches.arm = true;
    s.run(0.1, r);
    expect(s.fc.arming.armed).toBe(false);
    expect(s.fc.arming.reasons()).toEqual(["ANGLE", "ARM_SWITCH"]);
    s.state.q.set([1, 0, 0, 0]);
    s.state.w.fill(0);
    s.run(0.1, r);
    expect(s.fc.arming.reasons()).toEqual(["ARM_SWITCH"]);
    r.switches.arm = false;
    r.throttle = 0;
    s.run(0.1, r);
    expect(s.fc.arming.reasons()).toEqual(["THROTTLE"]);
  });

  test("disarmed, the motors stop (duty 0) on the fourth frame with the switch off", () => {
    const { s, r } = hovering();
    r.switches.arm = false;
    s.run(0.012, r); // three RX frames
    expect(s.fc.arming.armed).toBe(true);
    s.run(0.008, r);
    expect(s.fc.arming.armed).toBe(false);
    s.step(r);
    expect([...s.fc.duty]).toEqual([0, 0, 0, 0]);
  });
});

describe("flight", () => {
  test("a hover stays level and still", () => {
    const { s, r } = hovering();
    s.run(2, r);
    expect(Math.abs(s.fc.attitude.roll)).toBeLessThanOrEqual(5);
    expect(Math.abs(s.fc.attitude.pitch)).toBeLessThanOrEqual(5);
    for (const w of s.state.w) expect(Math.abs(w * DEG)).toBeLessThan(1);
    expect(Math.abs(s.state.v[2]!)).toBeLessThan(2.5);
  });

  for (const axis of [0, 1, 2] as const)
    test(`a half-stick step on ${["roll", "pitch", "yaw"][axis]}: reached fast, overshoot bounded, settled`, () => {
      const st = stepResponse(axis);
      // Actual rates 7/0/67 at half stick: 70 + 600·0.25·… = 185 °/s; the yaw stick's sign is inverted (nose right = −z)
      expect(Math.abs(st.target)).toBeCloseTo(185, 0);
      expect(Math.sign(st.target)).toBe(axis === 2 ? -1 : 1);
      expect(st.rise).toBeLessThan(axis === 2 ? 60 : 20);
      expect(st.overshoot).toBeLessThan(0.3);
      // (yaw, without D, overshoots a little and its iTerm brings it back slowly: ≈ 230 ms here)
      expect(st.settle).toBeLessThan(axis === 2 ? 300 : 60);
      expect(Math.abs(st.final - 1)).toBeLessThan(axis === 2 ? 0.05 : 0.03);
    });

  test("the four loop rates fly the same step; faster loops overshoot no more", () => {
    const r = [1000, 500, 250, 125].map((lt) => stepResponse(0, lt));
    for (const st of r) {
      expect(st.rise).toBeLessThan(20);
      expect(Math.abs(st.final - 1)).toBeLessThan(0.03);
    }
    for (let i = 1; i < r.length; i++) expect(r[i]!.overshoot).toBeLessThanOrEqual(r[i - 1]!.overshoot + 0.01);
  });

  test("airmode keeps the authority at zero throttle once the throttle was raised", () => {
    const run = (air: boolean) => {
      const cfg = defaultFcConfig();
      cfg.arming.airmode = air;
      const { s, r } = hovering(cfg);
      r.throttle = 0; // 50 %: past the airmode threshold (25 %)
      s.run(0.1, r);
      r.throttle = -1;
      r.roll = 1;
      s.run(0.02, r);
      const early = s.state.w[0]! * DEG;
      s.run(0.13, r);
      return { early, rate: s.state.w[0]! * DEG, sp: s.fc.rc.setpoint[0]!, active: s.fc.arming.airmodeActive };
    };
    const on = run(true);
    const off = run(false);
    expect(on.active).toBe(true);
    expect(off.active).toBe(false);
    // full stick (670 °/s) at zero throttle: without airmode the mixer's authority is halved — the roll starts twice slower
    expect(on.early).toBeGreaterThan(2 * off.early);
    expect(on.rate).toBeGreaterThan(0.9 * on.sp);
  });

  test("Angle levels the quad from 30° of roll, sticks centred", () => {
    const cfg = defaultFcConfig();
    const { s, r } = armed(cfg);
    r.switches.angle = true;
    r.throttle = HOVER;
    s.run(0.3, r);
    s.env.extForce = undefined;
    const a = (30 * Math.PI) / 360;
    s.state.q.set([Math.cos(a), Math.sin(a), 0, 0]);
    s.run(1, r);
    expect(s.fc.arming.angleMode).toBe(true);
    expect(Math.abs(s.fc.attitude.roll)).toBeLessThanOrEqual(10);
    expect(Math.abs(s.fc.attitude.pitch)).toBeLessThanOrEqual(10);
  });

  test("a full-stick roll flips the quad and comes back level when released", () => {
    const { s, r } = hovering();
    r.throttle = -0.2;
    r.roll = 1;
    let turned = 0;
    let prev = s.fc.attitude.roll;
    const n = Math.round(0.6 / s.dt);
    for (let i = 0; i < n && turned < 3600; i++) {
      s.step(r);
      let d = s.fc.attitude.roll - prev;
      if (d < -1800) d += 3600;
      prev = s.fc.attitude.roll;
      turned += d;
    }
    expect(turned).toBeGreaterThanOrEqual(3600);
    r.roll = 0;
    r.throttle = HOVER;
    s.run(0.3, r);
    for (const w of s.state.w) expect(Math.abs(w * DEG)).toBeLessThan(10);
  });

  test("launch control: armed with its switch in Acro it holds; past 20 % throttle it triggers", () => {
    const s = new DroneSim(af);
    s.env.extForce = Float64Array.of(0, 0, af.mass * s.env.g);
    const r = idleRadio();
    r.switches.launchControl = true;
    s.run(5.2, r);
    r.switches.arm = true;
    s.run(0.1, r);
    expect(s.fc.arming.launch).toBe("active");
    r.throttle = -0.5; // 25 %
    s.run(0.05, r);
    expect(s.fc.arming.launch).toBe("triggered");
  });

  test("the crash flip: armed upside down with its switch, the motors reversed; released, disarmed and blocked", () => {
    const s = new DroneSim(af);
    s.env.extForce = Float64Array.of(0, 0, af.mass * s.env.g);
    s.state.q.set([0, 1, 0, 0]);
    const r = idleRadio();
    r.switches.crashflip = true;
    s.run(5.2, r);
    expect(s.fc.arming.reasons()).toEqual([]);
    r.switches.arm = true;
    s.run(0.1, r);
    expect(s.fc.arming.crashFlip).toBe(true);
    expect(s.state.reversed).toBe(true);
    // roll stick right: the motors on one side spin backwards and push the body's +z side down — towards the ground
    r.roll = 1;
    r.throttle = -1;
    s.env.extForce = Float64Array.of(0, 0, 0);
    s.run(0.05, r);
    const pushing = [...s.state.thrust].filter((t) => t < 0).length;
    expect(pushing).toBeGreaterThan(0);
    for (const t of s.state.thrust) expect(t).toBeLessThanOrEqual(0);
    r.switches.crashflip = false;
    s.run(0.01, r);
    expect(s.fc.arming.armed).toBe(false);
    expect(s.fc.arming.lastDisarm).toBe("crashflip");
    // (the ESCs forwards again once the rotors have stopped — dynamics.ts escSense: a spinning rotor is braked first —, not before)
    const spinning = Math.max(...s.state.rotor) >= REVERSAL_RAD_S;
    expect(s.state.reversed).toBe(spinning);
    s.run(0.3, r);
    expect(Math.max(...s.state.rotor)).toBeLessThan(REVERSAL_RAD_S);
    expect(s.state.reversed).toBe(false);
    expect(s.fc.arming.reasons()).toContain("CRASHFLIP");
  });

  test("deterministic: the same radio flies the same bits", () => {
    const fly = () => {
      const { s, r } = hovering();
      r.roll = 0.7;
      r.pitch = -0.3;
      r.yaw = 0.2;
      s.run(0.4, r);
      return [...s.state.q, ...s.state.w, ...s.state.p, ...s.fc.duty];
    };
    expect(fly()).toEqual(fly());
  });
});
