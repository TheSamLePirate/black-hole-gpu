// The flown drone's gyro as its chip and frame make it (src/drone/sensors.ts; PLAN-DRONE-SIM-AAA DS1;
// docs/analyse-drone-sim/CAPTEURS-2026-12-10.md): the chip's white noise through its 258 Hz filter, the frame's vibration at
// hover and at high throttle against the public log's levels, its lines at the rotors' frequency; and in flight, through
// Betaflight's own filters, the residue the log shows (0.4–1 °/s above 80 Hz) — with the RPM filter's work as witness.
import { describe, expect, test } from "bun:test";
import { DroneSim, defaultFcConfig, idleRadio } from "../src/drone/fc/controller";
import { newSimState } from "../src/drone/dynamics";
import { FPV5_FREESTYLE as af } from "../src/drone/presets";
import { CLEAN_5IN_IMU, GyroSensor } from "../src/drone/sensors";

const FS = 8000;
const rms = (a: number[]) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

/** a 2nd-order Butterworth high-pass at fc over a series sampled at fs */
function highpass(x: number[], fc: number, fs: number): number[] {
  const w = Math.tan((Math.PI * fc) / fs);
  const q = Math.SQRT1_2;
  const n = 1 / (1 + w / q + w * w);
  const b0 = n;
  const b1 = -2 * n;
  const b2 = n;
  const a1 = 2 * (w * w - 1) * n;
  const a2 = (1 - w / q + w * w) * n;
  let z1 = 0;
  let z2 = 0;
  return x.map((v) => {
    const y = b0 * v + z1;
    z1 = b1 * v - a1 * y + z2;
    z2 = b2 * v - a2 * y;
    return y;
  });
}

function readings(omega: number, seconds: number, spec = CLEAN_5IN_IMU) {
  const g = new GyroSensor(spec, FS, 7);
  const s = newSimState(af);
  s.rotor.fill(omega);
  const out: number[][] = [[], [], []];
  for (let i = 0; i < seconds * FS; i++) {
    const r = g.sample(s, 1 / FS);
    if (i > 400) for (let a = 0; a < 3; a++) out[a]!.push(r[a]!);
  }
  return out;
}

describe("the drone's gyro sensor", () => {
  test("motors stopped, body still: the chip's white noise through its filter (0.0028 °/s/√Hz · √(1.11 · 258 Hz))", () => {
    const [r, p, y] = readings(0, 4);
    const expected = 0.0028 * Math.sqrt(1.11 * 258);
    for (const a of [r!, p!, y!]) {
      expect(Math.abs(mean(a))).toBeLessThan(0.005);
      expect(rms(a)).toBeGreaterThan(0.85 * expected);
      expect(rms(a)).toBeLessThan(1.15 * expected);
    }
  });

  test("at hover's rotor speed: ≈ 3 °/s RMS on roll and pitch, ≈ 2.4 on yaw (the log's 2.7 / 3.7 / 2.4)", () => {
    const [r, p, y] = readings(1097, 2);
    for (const a of [r!, p!]) {
      expect(rms(a)).toBeGreaterThan(2.6);
      expect(rms(a)).toBeLessThan(3.9);
    }
    expect(rms(y!)).toBeGreaterThan(1.8);
    expect(rms(y!)).toBeLessThan(3.0);
  });

  test("at 80 % of full speed (≈ 450 Hz): within the log's 4–12 °/s at 70–100 % throttle, after the chip's filter", () => {
    const [r, p] = readings(2830, 2);
    for (const a of [r!, p!]) {
      expect(rms(a)).toBeGreaterThan(4);
      expect(rms(a)).toBeLessThan(12);
    }
  });

  test("the vibration is a line at the rotors' frequency: it vanishes from a reading whose rotors stop", () => {
    const [still] = readings(0, 1);
    const [spun] = readings(1097, 1);
    expect(rms(spun!)).toBeGreaterThan(30 * rms(still!));
  });

  test("deterministic: the same seed, the same readings", () => {
    expect(readings(1500, 0.2)).toEqual(readings(1500, 0.2));
  });
});

describe("in flight, through Betaflight's filters", () => {
  /** the filtered gyro (gyroADCf, roll) over a second of hover: its RMS above 80 Hz */
  function residue(rpmHarmonics: number): number {
    const cfg = defaultFcConfig();
    cfg.gyro.rpmHarmonics = rpmHarmonics;
    const s = new DroneSim(af, cfg);
    s.env.extForce = Float64Array.of(0, 0, af.mass * s.env.g);
    const r = idleRadio();
    s.run(5.2, r);
    r.switches.arm = true;
    s.run(0.1, r);
    r.throttle = -0.3;
    s.run(0.3, r);
    s.env.extForce = undefined;
    r.throttle = -0.535;
    s.run(0.5, r);
    const g: number[] = [];
    for (let i = 0; i < FS; i++) {
      s.step(r);
      g.push(s.fc.gyro.gyroADCf[0]!);
    }
    return rms(highpass(g, 80, FS).slice(800));
  }

  test("the residue above 80 Hz is the log's (0.4–1 °/s), and the RPM filter is what brings it there", () => {
    const withRpm = residue(3);
    const without = residue(0);
    // (measured here: 0.78 on roll; the log: 0.4–1.1 °/s after Betaflight's filters)
    expect(withRpm).toBeGreaterThan(0.35);
    expect(withRpm).toBeLessThan(1.2);
    // witness: without the RPM filter, the motors' lines go through Betaflight's low-passes
    expect(without).toBeGreaterThan(1.5 * withRpm);
  });
});
