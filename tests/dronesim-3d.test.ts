// The FPV drone in Betaflight's 3D (21 Dec 2026, Sam: « manette des gaz relâchée à 50 % : du vrai zéro ; vers le bas,
// inverser »): the flight controller's FEATURE_3D (fc/mixer.ts set3d, rc.ts, arming.ts — mixer.c
// calculateThrottleAndCurrentMotorEndpoints, dshot.c's 3D endpoints, rc_controls.c's 3D throttle status, master e1187fde5), the
// ESCs' reversal braking the rotors first (dynamics.ts escSense), the pad's centred throttle (input/dronepad.ts « centre ») and
// when the game flies it (controller/droneflight.ts drone3dWanted). Each property has its witness: the same inputs without 3D.
import { describe, expect, test } from "bun:test";
import { drone3dWanted } from "../src/controller/droneflight";
import { REVERSAL_RAD_S } from "../src/drone/dynamics";
import { Arming } from "../src/drone/fc/arming";
import { DroneSim, defaultFcConfig, idleRadio, type Radio } from "../src/drone/fc/controller";
import {
  DSHOT_3D_FORWARD_MIN_THROTTLE,
  DSHOT_MAX_THROTTLE,
  DSHOT_MIN_THROTTLE,
  defaultMixerConfig,
  dutyOf3d,
  Mixer,
  type MixerInput,
} from "../src/drone/fc/mixer";
import { FPV5_FREESTYLE as af } from "../src/drone/presets";
import { DronePad } from "../src/input/dronepad";
import { FLYPAD_ID } from "../src/input/flypad";
import { throttlePercent3d } from "../src/ui/drone-osd";

const zeroPid = () => [0, 1, 2].map(() => ({ P: 0, I: 0, D: 0, F: 0, Sum: 0 }));
const inp = (rcThrottle: number, o: Partial<MixerInput> = {}): MixerInput => ({
  pid: zeroPid(),
  rcThrottle,
  armed: true,
  airmode: true,
  launchControl: false,
  launchControlPitchOnly: false,
  crashFlip: false,
  rcDeflection: [0, 0, 0],
  gyro: [0, 0, 0],
  cosTilt: 1,
  minMotorHz: 1e6,
  throttleRaised: true,
  timeUs: 0,
  ...o,
});
const mixer3d = () => {
  const m = new Mixer(defaultMixerConfig(), 125);
  m.set3d(true);
  return m;
};

describe("the mixer in 3D", () => {
  test("the middle is idle forwards, the top full forwards, the bottom full reversed; without 3D the bottom is idle", () => {
    const m = mixer3d();
    const idle = DSHOT_3D_FORWARD_MIN_THROTTLE + 0.055 * (DSHOT_MAX_THROTTLE - DSHOT_3D_FORWARD_MIN_THROTTLE);
    expect(m.step(inp(0.5), null)[0]).toBeCloseTo(idle, 0);
    expect(m.mixSign).toBe(1);
    expect(m.step(inp(1), null)[0]).toBeCloseTo(DSHOT_MAX_THROTTLE, 0);
    expect(m.step(inp(0), null)[0]).toBeCloseTo(DSHOT_3D_FORWARD_MIN_THROTTLE - 1, 0);
    expect(m.mixSign).toBe(-1);
    expect(dutyOf3d(m.motor[0]!)).toBeCloseTo(-1, 3);
    expect(dutyOf3d(idle)).toBeCloseTo(0.055, 2);
    // witness: the same mixer without 3D — the bottom is the forward idle, never reversed
    const n = new Mixer(defaultMixerConfig(), 125);
    expect(n.step(inp(0), null)[0]).toBeCloseTo(DSHOT_MIN_THROTTLE + 0.055 * 1999, 0);
    expect(n.mixSign).toBe(1);
  });

  test("back to the middle from below keeps the motors reversed (INVERTED_TO_DEADBAND), from above forwards", () => {
    const m = mixer3d();
    m.step(inp(0.2), null);
    m.step(inp(0.5), null);
    expect(m.mixSign).toBe(-1);
    expect(dutyOf3d(m.motor[0]!)).toBeLessThan(0);
    m.step(inp(0.8), null);
    m.step(inp(0.5), null);
    expect(m.mixSign).toBe(1);
    expect(dutyOf3d(m.motor[0]!)).toBeGreaterThan(0);
  });

  test("the throttle measured from the deadband, either way: half travel past it is half thrust", () => {
    // (held a second: the throttle boost's high-pass settled)
    const held = (m: Mixer, rc: number) => {
      for (let i = 0; i < 8000; i++) m.step(inp(rc, { timeUs: i * 125 }), null);
      return dutyOf3d(m.motor[0]!);
    };
    const fwd = held(mixer3d(), 0.55 + 0.45 / 2);
    const rev = held(mixer3d(), 0.45 - 0.45 / 2);
    expect(fwd).toBeCloseTo(0.055 + 0.945 * 0.5, 2);
    expect(rev).toBeCloseTo(-(0.055 + 0.945 * 0.5), 2);
  });

  test("a reversal holds the I-terms at zero for 250 ms; without one they are kept", () => {
    let resets = 0;
    const pid = { resetIterm: () => resets++, updateThrottle: () => {}, dynLpfDTermUpdate: () => {} } as never;
    const m = mixer3d();
    m.step(inp(0.8, { timeUs: 0 }), pid);
    resets = 0;
    m.step(inp(0.1, { timeUs: 1000 }), pid);
    m.step(inp(0.1, { timeUs: 200_000 }), pid);
    expect(resets).toBe(2);
    m.step(inp(0.1, { timeUs: 300_000 }), pid);
    m.step(inp(0.1, { timeUs: 400_000 }), pid);
    expect(resets).toBe(2);
  });

  test("the roll's mix negated reversed: the same roll asked turns the drone the same way", () => {
    const pid = zeroPid();
    pid[0]!.Sum = 100;
    const m = mixer3d();
    const fwd = [...m.step(inp(0.8, { pid }), null)].map(dutyOf3d);
    const rev = [...m.step(inp(0.2, { pid }), null)].map((v) => -dutyOf3d(v));
    // QUAD_X roll: motors 3 and 4 (left) +, 1 and 2 (right) −. Forwards, the left ones faster; reversed (thrust downwards), the
    // right ones faster — the same rolling torque
    expect(fwd[2]! > fwd[0]!).toBe(true);
    expect(rev[0]! > rev[2]!).toBe(true);
  });

  test("ALT HOLD flying keeps the motors forwards, its hover under the deadband", () => {
    const m = mixer3d();
    m.step(inp(0.3, { autopilotThrottle: 0.3 }), null);
    expect(m.mixSign).toBe(1);
    expect(dutyOf3d(m.motor[0]!)).toBeCloseTo(0.055 + 0.945 * 0.3, 2);
  });
});

describe("arming in 3D", () => {
  const frame = (throttle: number, arm: boolean, timeUs: number) => ({
    timeUs,
    receiving: true,
    throttle,
    switches: { ...idleRadio().switches, arm },
    cosTilt: 1,
  });
  test("the throttle's middle is low: it arms there, not at the bottom; without 3D the reverse", () => {
    // (past the boot grace and the link's recovery: frames every 4 ms for 6 s)
    const boot = (a: Arming, throttle: number) => {
      for (let t = 0; t <= 6e6; t += 4000) a.onRx(frame(throttle, false, t), null);
    };
    const a = new Arming();
    a.feature3d = true;
    boot(a, -1);
    expect(a.reasons()).toEqual(["THROTTLE"]);
    a.onRx(frame(0, false, 6.1e6), null);
    expect(a.reasons()).toEqual([]);
    // (the switch read a frame late, as processRxModes does)
    a.onRx(frame(0, true, 6.2e6), null);
    a.onRx(frame(0, true, 6.204e6), null);
    expect(a.armed).toBe(true);
    // witness: without 3D the middle is half throttle
    const b = new Arming();
    boot(b, 0);
    expect(b.reasons()).toEqual(["THROTTLE"]);
  });
});

/** Booted on a hand (its weight held), past the boot grace, in 3D or not, armed at the middle (3D) or the bottom. */
function armed(on3d: boolean): { s: DroneSim; r: Radio } {
  const s = new DroneSim(af, defaultFcConfig(), undefined, false);
  expect(s.fc.setFeature3d(on3d)).toBe(true);
  s.env.extForce = Float64Array.of(0, 0, af.mass * s.env.g);
  const r = idleRadio();
  r.throttle = on3d ? 0 : -1;
  s.run(5.2, r);
  r.switches.arm = true;
  s.run(0.1, r);
  expect(s.fc.arming.armed).toBe(true);
  return { s, r };
}
const thrust = (s: DroneSim) => [...s.state.thrust].reduce((a, b) => a + b, 0);

describe("the drone flown in 3D", () => {
  test("the middle: idle, far under its weight; up: it climbs; down: braked, reversed, pushed the other way", () => {
    const { s, r } = armed(true);
    s.run(0.3, r);
    expect(Math.abs(thrust(s))).toBeLessThan(0.15 * af.mass * s.env.g);
    expect(s.state.reversed).toBe(false);
    r.throttle = 0.6;
    s.run(0.3, r);
    expect(thrust(s)).toBeGreaterThan(af.mass * s.env.g);
    // pulled down: the rotors first braked under the reversal speed — never a reversed thrust while they still spin forwards
    r.throttle = -0.6;
    let sawBrake = false;
    for (let i = 0; i < Math.round(0.4 / s.dt); i++) {
      s.step(r);
      if (!s.state.reversed && s.fc.reversed) {
        sawBrake = true;
        expect(thrust(s)).toBeGreaterThanOrEqual(0);
      }
    }
    expect(sawBrake).toBe(true);
    expect(s.state.reversed).toBe(true);
    expect(thrust(s)).toBeLessThan(-0.5 * af.mass * s.env.g);
    // and back to the middle: still reversed, idling (INVERTED_TO_DEADBAND)
    r.throttle = 0;
    s.run(0.2, r);
    expect(s.state.reversed).toBe(true);
    expect(Math.abs(thrust(s))).toBeLessThan(0.15 * af.mass * s.env.g);
  });

  test("witness: without 3D the bottom of the stick never reverses the motors", () => {
    const { s, r } = armed(false);
    r.throttle = 0.2;
    s.run(0.3, r);
    r.throttle = -1;
    s.run(0.4, r);
    expect(s.state.reversed).toBe(false);
    for (const t of s.state.thrust) expect(t).toBeGreaterThanOrEqual(0);
  });

  test("symmetric 3D props push as hard reversed as forwards; witness: cambered ones far less (half the thrust at a speed, their lighter load spins them faster)", () => {
    // (full up then full down, from the same armed start: each thrust read 0.15 s after its rotors took the direction)
    const full = (sym: boolean, down: boolean) => {
      const { s, r } = armed(true);
      s.state.symmetricProps = sym;
      r.throttle = down ? -1 : 1;
      let t0 = -1;
      for (let i = 0; i < Math.round(0.6 / s.dt); i++) {
        s.step(r);
        if (t0 < 0 && s.state.reversed === down && Math.abs(thrust(s)) > 0) t0 = s.state.t;
        if (t0 >= 0 && s.state.t - t0 >= 0.15) break;
      }
      return thrust(s);
    };
    const fwd = full(true, false);
    const sym = full(true, true);
    const cam = full(false, true);
    expect(fwd).toBeGreaterThan(2 * af.mass * 9.81);
    expect(Math.abs(sym) / fwd).toBeGreaterThan(0.85);
    expect(Math.abs(sym) / fwd).toBeLessThan(1.15);
    expect(Math.abs(cam) / fwd).toBeLessThan(0.75);
    // (forwards the props are the same: symmetric changes nothing there)
    expect(full(false, false)).toBeCloseTo(fwd, 6);
  });

  test("3D is taken disarmed only", () => {
    const { s } = armed(false);
    expect(s.fc.setFeature3d(true)).toBe(false);
    expect(s.fc.feature3d).toBe(false);
  });

  test("the rotors spun down before a new direction: the reversal speed is a near stop", () => {
    expect(REVERSAL_RAD_S).toBeLessThan(0.02 * 3000);
  });
});

describe("the pad's centred throttle", () => {
  const axes = (ly: number) => [0, ly, 0, 0];
  test("let go: the middle (no thrust in 3D); pushed up: full; pulled down: the bottom; its drift taken out", () => {
    const p = new DronePad();
    expect(p.step(axes(0), [], 2, "centre").throttle).toBe(0.5);
    expect(p.step(axes(0.04), [], 2, "centre").throttle).toBe(0.5);
    expect(p.step(axes(-1), [], 2, "centre").throttle).toBe(1);
    expect(p.step(axes(1), [], 2, "centre").throttle).toBe(0);
    // witness: the radio-like stick reads the drift as throttle
    expect(p.step(axes(0.04), [], 2, "stick").throttle).not.toBe(0.5);
    expect(p.step(axes(0), [0, 0, 0, 0, 0, 0, 0, 0], 2, "trigger").throttle).toBe(0);
  });

  test("3D flown with a pad set to « centre » only — no photo drone, no radio, no pad; the Flypad as any pad", () => {
    const pad = { id: "Xbox", axes: [0, 0, 0, 0] };
    expect(drone3dWanted({ droneThrottle: "centre" }, false, false, pad)).toBe(true);
    expect(drone3dWanted({ droneThrottle: "trigger" }, false, false, pad)).toBe(false);
    expect(drone3dWanted({ droneThrottle: "centre" }, true, false, pad)).toBe(false);
    expect(drone3dWanted({ droneThrottle: "centre" }, false, true, pad)).toBe(false);
    // (the Flypad too, its throttle stick sprung to its middle — 22 Dec 2026)
    expect(drone3dWanted({ droneThrottle: "centre" }, false, false, { id: FLYPAD_ID, axes: [0, 0, 0, 0] })).toBe(true);
    expect(drone3dWanted({ droneThrottle: "stick" }, false, false, { id: FLYPAD_ID, axes: [0, 0, 0, 0] })).toBe(false);
    expect(drone3dWanted({ droneThrottle: "centre" }, false, false, null)).toBe(false);
  });
});

describe("the OSD's 3D throttle", () => {
  test("signed about the middle, 0 inside its deadband, as Betaflight's calculateThrottlePercent", () => {
    expect(throttlePercent3d(0.5)).toBe(0);
    expect(throttlePercent3d(0.54)).toBe(0);
    expect(throttlePercent3d(1)).toBe(100);
    expect(throttlePercent3d(0)).toBe(-100);
    expect(throttlePercent3d(0.25)).toBe(-44);
  });
});
